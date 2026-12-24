/**
 * Dispatch 207-D regressions for the local-identity confirmation lifecycle:
 *  - CCE-01: unloading during a retry sleep (or while a bounded lookup is in
 *    flight) must not issue another desktop/hosts lookup, must release every
 *    withTimeout timer at once and must not leave the round waiting for the
 *    10s per-attempt bound to expire.
 *  - CCE-02: the settings-only screen registered while a local desktop bridge
 *    is persistently failing belongs to a possibly-local installation; once
 *    the bridge recovers and the installation turns out to be a remote
 *    `mismatch`, that registration must be revoked silently and exactly once.
 *
 * Deterministic clock/timer tracking: the plugin schedules the retry sleep and
 * the bounded identity lookups with the global setTimeout (there is no clock
 * injection for them), so the tests below install Node's mock setTimeout and
 * wrap it to keep an exact ledger of pending timers. No test waits real time.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PERSISTENT_REPORT_ROUNDS, confirmLocalIdentity, installClickExplorer } from '../client/gesture.ts';

const settled = () => new Promise((resolve) => setImmediate(resolve));
const flush = async (n = 8) => { for (let i = 0; i < n; i += 1) await settled(); };

/**
 * Enables Node's mocked setTimeout and records every timer the code under test
 * creates until it fires or is cleared. `pending` maps handle -> delay (ms).
 * Node restores its own globals when the test ends.
 */
function trackMockTimers(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const mockSetTimeout = globalThis.setTimeout;
  const mockClearTimeout = globalThis.clearTimeout;
  const pending = new Map();
  globalThis.setTimeout = (fn, ms, ...args) => {
    let handle;
    const run = (...callArgs) => {
      pending.delete(handle);
      return fn(...callArgs);
    };
    handle = mockSetTimeout(run, ms, ...args);
    pending.set(handle, ms);
    return handle;
  };
  globalThis.clearTimeout = (handle) => {
    pending.delete(handle);
    return mockClearTimeout(handle);
  };
  return pending;
}

async function advanceUntil(t, predicate, { maxTicks = 400, stepMs = 20, label = 'condition' } = {}) {
  await flush();
  for (let i = 0; i < maxTicks; i += 1) {
    if (predicate()) return;
    t.mock.timers.tick(stepMs);
    await flush();
  }
  assert.ok(predicate(), `advanceUntil: ${label} not reached within ${maxTicks * stepMs}ms virtual time`);
}

async function advanceVirtual(t, ticks, stepMs = 20) {
  for (let i = 0; i < ticks; i += 1) {
    t.mock.timers.tick(stepMs);
    await flush();
  }
}

function createHarness(options = {}) {
  const listeners = [];
  const opens = [];
  const errors = [];
  const warns = [];
  const debugs = [];
  const diagnostics = [];
  const registrations = [];
  const sleeps = [];
  const commands = [];
  let activeSettings = 0;
  const document = {
    addEventListener(_name, handler) { listeners.push(handler); },
    removeEventListener(_name, handler) { const i = listeners.indexOf(handler); if (i >= 0) listeners.splice(i, 1); },
  };
  const desktop = {
    platform: 'win32',
    invoke: async (command) => {
      commands.push(command);
      return options.status ? options.status(commands.length) : { serverId: options.desktopId ?? 'desktop-local' };
    },
  };
  const surface = {
    document,
    desktop,
    showError: (message) => errors.push(message),
    confirm: async () => true,
    warn: (message) => warns.push(message),
    debug: (message) => debugs.push(message),
    identityTimeoutMs: options.identityTimeoutMs ?? 10_000,
    identityRetryDelaysMs: options.identityRetryDelaysMs ?? [],
    identityRoundDelaysMs: options.identityRoundDelaysMs ?? [0, 0, 0],
    persistentReportRounds: options.persistentReportRounds ?? PERSISTENT_REPORT_ROUNDS,
    // By default retries wait on an immediate injected sleep. CCE-01 tests that
    // need the production abortable sleep leave `useDefaultSleep` on.
    ...(options.useDefaultSleep ? {} : { sleep: async (ms) => { sleeps.push(ms); } }),
  };
  const install = (label = options.desktopId ?? 'desktop-local', identity = options.identity) => installClickExplorer({
    getDaemonIdentity: identity ?? (async () => ({ serverId: label })),
    openPath: async (path) => { opens.push({ id: label, path }); },
    resolvePath: async (path) => ({ exists: true, path, directory: 'C:\\work', kind: 'file' }),
    watchMappings: () => { registrations.push(`watch:${label}`); return () => registrations.push(`unwatch:${label}`); },
    registerLocalUi: () => { registrations.push(`ui:${label}`); return () => registrations.push(`unui:${label}`); },
    registerSettingsScreen: () => {
      registrations.push(`settings:${label}`);
      activeSettings += 1;
      return () => { registrations.push(`unsettings:${label}`); activeSettings -= 1; };
    },
    ...(options.appInstanceId === undefined ? {} : { appInstanceId: options.appInstanceId }),
    reportDiagnostic: (report) => diagnostics.push(report),
  }, surface);
  return {
    listeners, opens, errors, warns, debugs, diagnostics, registrations, sleeps, commands, surface, install,
    get activeSettings() { return activeSettings; },
  };
}

// ---------------------------------------------------------------------------
// CCE-01: cancellation at every boundary of the bounded identity lookup
// ---------------------------------------------------------------------------

test('CCE-01: dispose during the daemon-not-ready retry sleep stops later lookups and leaves zero active timers', async (t) => {
  const timers = trackMockTimers(t);
  let desktopCalls = 0;
  let identityCalls = 0;
  let disposed = false;
  const never = () => new Promise(() => {});
  const h = createHarness({
    // First attempt: the bridge answers, but the local daemon has no id yet
    // (the normal daemon-not-ready startup window) and the installation id is
    // already known. After cleanup both surfaces hang: the old loop would
    // re-enter the lookup and hold two 10s withTimeout timers on them.
    status: () => {
      desktopCalls += 1;
      return disposed ? never() : { serverId: '', status: 'starting', hostname: 'DESKTOP-BOX' };
    },
    identity: () => {
      identityCalls += 1;
      return disposed ? never() : Promise.resolve({ serverId: 'remote-host' });
    },
    identityTimeoutMs: 10_000,
    identityRetryDelaysMs: [1000, 2000, 5000],
    identityRoundDelaysMs: [30_000],
    useDefaultSleep: true,
  });
  const dispose = h.install('remote-host');
  await flush();
  assert.deepEqual([...timers.values()], [1000], 'first daemon-not-ready attempt is sleeping before retry 1');
  assert.deepEqual(h.commands, ['desktop_daemon_status'], 'only the desktop bridge was asked');
  assert.equal(h.activeSettings, 0, 'a merely not-ready installation registers nothing');

  dispose();
  disposed = true;
  assert.deepEqual([...timers.values()], [], 'dispose clears the abortable retry sleep synchronously');
  await flush(12);
  const snapshot = {
    desktopCalls, identityCalls,
    activeTimersMs: [...timers.values()],
    commands: [...h.commands],
    listeners: h.listeners.length,
    warns: [...h.warns],
    registrations: [...h.registrations],
  };
  assert.deepEqual(snapshot, {
    desktopCalls: 1, identityCalls: 1,
    activeTimersMs: [],
    commands: ['desktop_daemon_status'],
    listeners: 0,
    warns: [],
    registrations: [],
  }, 'no desktop/hosts lookup after cleanup and no residual withTimeout timers');

  // Virtual time passes far beyond the 10s per-attempt bound and the retry
  // delays: nothing may fire, resume or be reported later.
  t.mock.timers.tick(60_000);
  await flush(12);
  assert.deepEqual(
    { desktopCalls, identityCalls, activeTimersMs: [...timers.values()], warns: h.warns.length, listeners: h.listeners.length },
    { desktopCalls: 1, identityCalls: 1, activeTimersMs: [], warns: 0, listeners: 0 },
    'a disposed round never wakes up on the old 10s timeout schedule',
  );
});

test('CCE-01: dispose aborts in-flight identity attempts at once and clears both bounded timers', async (t) => {
  const timers = trackMockTimers(t);
  let desktopCalls = 0;
  let identityCalls = 0;
  const h = createHarness({
    status: () => { desktopCalls += 1; return new Promise(() => {}); },
    identity: () => { identityCalls += 1; return new Promise(() => {}); },
    identityTimeoutMs: 10_000,
    identityRetryDelaysMs: [1000, 2000, 5000],
    identityRoundDelaysMs: [30_000],
    useDefaultSleep: true,
  });
  const dispose = h.install('desktop-local');
  await flush();
  assert.deepEqual([...timers.values()], [10_000, 10_000], 'both bounded lookups hold their timeout timer');
  assert.equal(desktopCalls, 1);
  assert.equal(identityCalls, 1);

  dispose();
  const immediatelyAfterDispose = [...timers.values()];
  await flush(12);
  const snapshot = {
    timersRightAfterDispose: immediatelyAfterDispose,
    activeTimersMs: [...timers.values()],
    desktopCalls, identityCalls,
    commands: [...h.commands],
    listeners: h.listeners.length,
    warns: [...h.warns],
    diagnostics: h.diagnostics.map((d) => d.reason),
    registrations: [...h.registrations],
  };
  assert.deepEqual(snapshot, {
    timersRightAfterDispose: [],
    activeTimersMs: [],
    desktopCalls: 1, identityCalls: 1,
    commands: ['desktop_daemon_status'],
    listeners: 0,
    warns: [],
    diagnostics: [],
    registrations: [],
  }, 'dispose rejects the bounded attempts immediately, ends the round promptly and leaves no timer');

  // Advancing past the 10s bound proves the round already ended: nothing fires.
  t.mock.timers.tick(60_000);
  await flush(12);
  assert.deepEqual(
    { desktopCalls, identityCalls, activeTimersMs: [...timers.values()], warns: h.warns.length, diagnostics: h.diagnostics.length },
    { desktopCalls: 1, identityCalls: 1, activeTimersMs: [], warns: 0, diagnostics: 0 },
  );
});

test('CCE-01: aborting a pending identity lookup settles confirmLocalIdentity promptly with query-failed', async (t) => {
  const timers = trackMockTimers(t);
  const controller = new AbortController();
  let desktopCalls = 0;
  let identityCalls = 0;
  const pending = confirmLocalIdentity({
    invoke: () => { desktopCalls += 1; return new Promise(() => {}); },
    getDaemonIdentity: () => { identityCalls += 1; return new Promise(() => {}); },
    timeoutMs: 10_000,
    retryDelaysMs: [1000, 2000, 5000],
    sleep: async () => {},
    isCancelled: () => false,
    signal: controller.signal,
  });
  await flush();
  assert.deepEqual([...timers.values()], [10_000, 10_000], 'two bounded attempts are pending');
  controller.abort();
  const outcome = await Promise.race([
    pending.then((value) => ({ settled: true, value })),
    new Promise((resolve) => setImmediate(() => resolve({ settled: false }))),
  ]);
  const snapshot = {
    outcome: outcome.settled ? outcome.value : 'still-pending',
    activeTimersMs: [...timers.values()],
    desktopCalls, identityCalls,
  };
  assert.deepEqual(snapshot, { outcome: 'query-failed', activeTimersMs: [], desktopCalls: 1, identityCalls: 1 });
});

test('CCE-01: abort ends a retry sleep promptly even when an injected sleep ignores the signal', async () => {
  const controller = new AbortController();
  let desktopCalls = 0;
  let identityCalls = 0;
  let sleepCalls = 0;
  let releaseSleep;
  const pending = confirmLocalIdentity({
    invoke: async () => { desktopCalls += 1; return { serverId: '', status: 'starting' }; },
    getDaemonIdentity: async () => { identityCalls += 1; return { serverId: 'desktop-local' }; },
    timeoutMs: 10_000,
    retryDelaysMs: [1000, 2000, 5000],
    sleep: () => { sleepCalls += 1; return new Promise((resolve) => { releaseSleep = resolve; }); },
    isCancelled: () => false,
    signal: controller.signal,
  });
  await flush();
  assert.deepEqual({ desktopCalls, identityCalls, sleepCalls }, { desktopCalls: 1, identityCalls: 1, sleepCalls: 1 });
  controller.abort();
  const outcome = await Promise.race([
    pending.then((value) => ({ settled: true, value })),
    new Promise((resolve) => setImmediate(() => resolve({ settled: false }))),
  ]);
  releaseSleep?.();
  await flush();
  const snapshot = {
    outcome: outcome.settled ? outcome.value : 'still-pending',
    desktopCalls, identityCalls, sleepCalls,
  };
  assert.deepEqual(snapshot, { outcome: 'query-failed', desktopCalls: 1, identityCalls: 1, sleepCalls: 1 });
});

// ---------------------------------------------------------------------------
// CCE-02: a remote mismatch revokes a previously registered settings-only UI
// ---------------------------------------------------------------------------

test('CCE-02: a recovered remote mismatch revokes the settings-only registration made during a persistent bridge outage', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let broken = true;
  const h = createHarness({
    desktopId: 'desktop-local',
    // Persistent desktop bridge failure for the first two rounds.
    status: () => {
      if (broken) throw new Error('bridge gone');
      return { serverId: 'desktop-local', status: 'running', hostname: 'DESKTOP-BOX' };
    },
    // The installation itself belongs to a remote daemon the whole time.
    identity: async () => ({ serverId: 'remote-host' }),
    identityTimeoutMs: 20,
    identityRetryDelaysMs: [0],
    identityRoundDelaysMs: [0, 0, 0],
    persistentReportRounds: 2,
    appInstanceId: 'app-cce-02',
  });
  const dispose = h.install('remote-host');
  await advanceUntil(t, () => h.warns.length === 1, { label: 'the persistent-failure warning' });
  assert.deepEqual(h.registrations, ['settings:remote-host'], 'persistent desktop-bridge-failed keeps the settings screen while it may be local');
  assert.equal(h.activeSettings, 1, 'exactly one settings contribution is active');
  assert.equal(h.warns.length, 1);
  assert.deepEqual(h.diagnostics.map((d) => d.reason), ['desktop-bridge-failed']);
  const warnsBeforeRecovery = [...h.warns];
  const diagnosticsBeforeRecovery = [...h.diagnostics];

  // The bridge recovers and reports the local desktop id; the installation id
  // is different, so this round resolves to the remote `mismatch` outcome.
  broken = false;
  // Enough virtual time for the in-flight round and several zero-delay rounds.
  await advanceVirtual(t, 10);
  const snapshot = {
    registrations: [...h.registrations],
    activeSettings: h.activeSettings,
    warnsUnchanged: JSON.stringify(h.warns) === JSON.stringify(warnsBeforeRecovery),
    newDiagnostics: h.diagnostics.slice(diagnosticsBeforeRecovery.length).map((d) => d.reason),
    listeners: h.listeners.length,
  };
  assert.deepEqual(snapshot, {
    registrations: ['settings:remote-host', 'unsettings:remote-host'],
    activeSettings: 0,
    warnsUnchanged: true,
    newDiagnostics: [],
    listeners: 0,
  }, 'the recovered mismatch silently revokes the settings-only screen and registers nothing else');

  // A confirmed mismatch is final: far more virtual time adds no rounds, no
  // warning, no diagnostic, no second registration and no duplicate cleanup.
  await advanceVirtual(t, 25);
  assert.deepEqual(h.registrations, ['settings:remote-host', 'unsettings:remote-host'], 'revocation ran exactly once');
  assert.equal(h.activeSettings, 0);
  assert.equal(h.warns.length, 1, 'no warning is emitted by the recovered mismatch');
  assert.equal(h.diagnostics.length, 1, 'no diagnostic is emitted by the recovered mismatch');
  assert.equal(h.listeners.length, 0, 'a remote installation never mounts the click takeover');

  // Final plugin cleanup must not stop the already-revoked registration again.
  dispose();
  assert.deepEqual(h.registrations, ['settings:remote-host', 'unsettings:remote-host'], 'dispose does not call the revoked stop twice');
  assert.equal(h.activeSettings, 0);
});
