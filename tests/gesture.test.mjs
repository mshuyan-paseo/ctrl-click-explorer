import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_MESSAGE_LINK_SELECTOR, installClickExplorer, isExecutablePath } from '../client/gesture.ts';

function harness(options = {}) {
  let handler;
  const opens = [], confirmations = [], requests = [], reveals = [], errors = [], asks = [], replays = [];
  const doc = {
    addEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); handler = fn; },
    removeEventListener(name, fn, capture) { assert.equal(handler, fn); assert.equal(capture, true); handler = undefined; },
    defaultView: undefined,
  };
  const desktop = options.desktop ?? { platform: 'win32', editor: {
    listTargets: async () => [{ id: 'explorer', kind: 'file-manager' }],
    openTarget: async input => { reveals.push(input); },
  } };
  const surface = { document: doc, desktop, showError: message => errors.push(message),
    confirm: async message => { asks.push(message); return options.confirm ? options.confirm(message) : true; },
    replayClick: anchor => { replays.push(anchor); },
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.sleep ? { sleep: options.sleep } : {}),
    ...(options.identityTimeoutMs === undefined ? {} : { identityTimeoutMs: options.identityTimeoutMs }),
    ...(options.identityRetryDelaysMs === undefined ? {} : { identityRetryDelaysMs: options.identityRetryDelaysMs }),
    ...(options.warn ? { warn: options.warn } : {}),
    ...(options.messageLinkSelector ? { messageLinkSelector: options.messageLinkSelector } : {}),
  };
  const cleanup = installClickExplorer({
    openPath: async (path, confirmed) => { opens.push(path); confirmations.push(confirmed === true); return options.open?.(path); },
    resolvePath: async path => {
      requests.push(path);
      if (options.resolve) return options.resolve(path);
      // 228-B CCE-F5 contract update: the default double now models the REAL
      // server response for the file paths these tests click (`kind:'file'`,
      // confirmed flag still false for non-executables). The old default
      // claimed every path was a directory, which the server never returns for
      // an existing `app.exe`/`.bat` file and which CCE-F5 now correctly treats
      // as a folder (no executable confirmation). Assertions are unchanged.
      return { exists: true, path, directory: path, kind: 'file' };
    },
    ...(options.actions ?? {}),
  }, surface);
  // Anchors sit inside a message row unless a test opts out, as app navigation does.
  const anchor = href => ({ getAttribute: () => href, isConnected: true,
    closest: selector => selector === 'a[href]' ? anchor(href) : (options.inMessage === false || !selector.includes('data-message-id') ? null : { 'data-message-id': 'm1' }) });
  const clickEl = (el, overrides = {}) => {
    const event = { isTrusted: true, button: 0, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      target: { closest: selector => selector === 'a[href]' ? el : (options.inMessage === false || !selector.includes('data-message-id') ? null : { 'data-message-id': 'm1' }) }, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...overrides };
    handler?.(event); return event;
  };
  const click = (href, overrides = {}) => clickEl(anchor(href), overrides);
  return { opens, confirmations, requests, reveals, errors, asks, replays, click, clickEl, anchor, cleanup, get mounted() { return !!handler; } };
}
const settled = () => new Promise(resolve => setImmediate(resolve));

test('a plain click opens the file through its default application', async () => {
  const h = harness();
  const event = h.click('C:/work/报告 最终版.pdf');
  await settled();
  assert.equal(event.prevented, true); assert.equal(event.stopped, true);
  assert.deepEqual(h.opens, ['C:\\work\\报告 最终版.pdf']);
  assert.deepEqual(h.reveals, []);
  assert.deepEqual(h.replays, []);
  h.cleanup(); assert.equal(h.mounted, false);
});

test('file URL links rendered by Paseo open the same way', async () => {
  const h = harness();
  h.click('file:///E:/workspace/demo-app/agents/deployer/docs/frontend-integration-api.md:1');
  await settled();
  assert.deepEqual(h.opens, ['E:\\workspace\\demo-app\\agents\\deployer\\docs\\frontend-integration-api.md']);
  h.cleanup();
});

test('Ctrl+click still reveals the file in the file manager', async () => {
  const h = harness({ resolve: path => ({ exists: true, path, directory: 'C:\\work', kind: 'file' }) });
  h.click('C:/work/report.md:12', { ctrlKey: true });
  await settled();
  assert.deepEqual(h.opens, []);
  assert.deepEqual(h.requests, ['C:\\work\\report.md']);
  assert.deepEqual(h.reveals, [{ editorId: 'explorer', workspacePath: 'C:\\work', filePath: 'C:\\work\\report.md' }]);
  h.cleanup();
});

test('executables ask first and a cancel never launches anything', async () => {
  const cancelled = harness({ confirm: () => false });
  cancelled.click('C:/work/app.exe:12'); await settled();
  assert.equal(cancelled.asks.length, 1); assert.deepEqual(cancelled.opens, []);
  cancelled.cleanup();

  const accepted = harness({ confirm: () => true });
  accepted.click('C:/work/app.exe:12'); await settled();
  assert.equal(accepted.asks.length, 1); assert.deepEqual(accepted.opens, ['C:\\work\\app.exe']);
  accepted.cleanup();
});

test('non-executable files never interrupt the user with a confirmation', async () => {
  const h = harness();
  for (const href of ['C:/work/report.md', 'C:/work/data.json', 'C:/work/图片.png', 'C:/work/archive.zip']) {
    h.click(href); await settled();
  }
  assert.equal(h.asks.length, 0);
  assert.deepEqual(h.opens, ['C:\\work\\report.md', 'C:\\work\\data.json', 'C:\\work\\图片.png', 'C:\\work\\archive.zip']);
  h.cleanup();
});

test('websites, unsupported modifiers and synthetic clicks remain untouched', async () => {
  const h = harness();
  for (const [href, mods] of [['https://example.com', {}], ['C:/work', { altKey: true }], ['C:/work', { button: 1 }], ['C:/work', { isTrusted: false }], ['C:/work', { shiftKey: true }], ['C:/work/a.ts', { metaKey: true }]]) {
    const event = h.click(href, mods); assert.equal(event.prevented, false);
  }
  await settled(); assert.equal(h.requests.length, 0); assert.equal(h.opens.length, 0); h.cleanup();
});

test('a right click is left for the native context menu', async () => {
  const h = harness();
  // button 2 is what a right click reports; the context menu itself is a separate event.
  const event = h.click('C:/work/a.ts', { button: 2 });
  assert.equal(event.prevented, false); assert.equal(event.stopped, false);
  await settled(); assert.equal(h.requests.length, 0); assert.equal(h.opens.length, 0); h.cleanup();
});

function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }

test('a click on another link while one is in flight is handed to Paseo, not dropped', async () => {
  const first = deferred();
  const h = harness({ resolve: path => path === 'C:\\one' ? first.promise : { exists: true, path, directory: path, kind: 'directory' } });
  const one = h.click('C:/one');
  assert.equal(one.prevented, true);
  const other = h.click('C:/two');
  assert.equal(other.prevented, false, 'another link keeps its native click');
  assert.equal(other.stopped, false);
  first.resolve({ exists: true, path: 'C:\\one', directory: 'C:\\one', kind: 'directory' });
  await settled();
  assert.deepEqual(h.opens, ['C:\\one']);
  // busy is released after the first click completes
  const again = h.click('C:/two');
  assert.equal(again.prevented, true);
  await settled();
  assert.deepEqual(h.opens, ['C:\\one', 'C:\\two']);
  h.cleanup();
});

test('a repeat click on the link still opening is swallowed as a double click', async () => {
  const first = deferred();
  const h = harness({ resolve: () => first.promise });
  const link = h.anchor('C:/one');
  h.clickEl(link); h.clickEl(link);
  assert.equal(h.requests.length, 1, 'the second click never reaches the daemon');
  first.resolve({ exists: true, path: 'C:\\one', directory: 'C:\\one', kind: 'directory' });
  await settled();
  assert.deepEqual(h.opens, ['C:\\one']);
  h.cleanup();
});

test('busy is released after a failure and a later click still opens', async () => {
  let fail = true;
  const h = harness({ resolve: async path => { if (fail) throw new Error('EACCES'); return { exists: true, path, directory: path, kind: 'directory' }; } });
  h.click('C:/one'); await settled();
  assert.equal(h.errors.length, 1); assert.deepEqual(h.opens, []);
  fail = false;
  const next = h.click('C:/two'); await settled();
  assert.equal(next.prevented, true);
  assert.deepEqual(h.opens, ['C:\\two']);
  h.cleanup();
});

test('a stuck resolve times out, reports it and releases busy', async () => {
  const h = harness({ resolve: path => path === 'C:\\one' ? new Promise(() => {}) : { exists: true, path, directory: path, kind: 'directory' }, timeoutMs: 20 });
  h.click('C:/one'); await settled();
  assert.equal(h.errors.length, 0, 'still pending');
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(h.errors.length, 1);
  assert.match(h.errors[0], /超时/);
  const next = h.click('C:/two'); await settled();
  assert.equal(next.prevented, true);
  assert.deepEqual(h.opens, ['C:\\two']);
  h.cleanup();
});

test('a stuck open times out and releases busy without opening twice', async () => {
  const h = harness({ open: () => new Promise(() => {}), timeoutMs: 20 });
  h.click('C:/one'); await settled();
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.match(h.errors[0], /超时/);
  assert.deepEqual(h.opens, ['C:\\one']);
  h.cleanup();
});

// A timeout only stops the waiting; the underlying call keeps running. Once
// the user has been told "timed out", a late answer must not open, reveal or
// replay anything (CC-R3-1).
const TIMEOUT_MS = 20;
const untilExpired = () => new Promise(resolve => setTimeout(resolve, 60));
const FLUSH = async () => { for (let i = 0; i < 5; i += 1) await settled(); };

test('a path that resolves after the timeout is not opened', async () => {
  const slow = deferred();
  const h = harness({ resolve: () => slow.promise, timeoutMs: TIMEOUT_MS });
  h.click('C:/one');
  await untilExpired();
  assert.equal(h.errors.length, 1); assert.match(h.errors[0], /超时/);
  slow.resolve({ exists: true, path: 'C:\\one', directory: 'C:\\one', kind: 'directory' });
  await FLUSH();
  assert.deepEqual(h.opens, [], 'a late answer must not open the file');
  assert.equal(h.errors.length, 1, 'a late answer must not add a second notice');
  h.cleanup();
});

test('a late "missing" answer after the timeout is not replayed to the page', async () => {
  const slow = deferred();
  const h = harness({ resolve: () => slow.promise, timeoutMs: TIMEOUT_MS });
  h.click('C:/one');
  await untilExpired();
  assert.equal(h.errors.length, 1); assert.match(h.errors[0], /超时/);
  slow.resolve({ exists: false, path: 'C:\\one', code: 'ENOENT' });
  await FLUSH();
  assert.deepEqual(h.replays, [], 'the click was already reported as timed out');
  assert.deepEqual(h.opens, []);
  h.cleanup();
});

test('a human confirmation may outlast the RPC timeout and still opens', async () => {
  const answer = deferred();
  const h = harness({ confirm: () => answer.promise, timeoutMs: TIMEOUT_MS });
  h.click('C:/work/app.exe');
  await untilExpired();
  assert.equal(h.asks.length, 1, 'the path resolved and the confirmation was requested');
  assert.equal(h.errors.length, 0, 'the confirmation is not on the backend RPC clock');
  answer.resolve(true);
  await FLUSH();
  assert.deepEqual(h.opens, ['C:\\work\\app.exe'], 'a "yes" after the RPC timeout is still honoured');
  h.cleanup();
});

test('after a slow confirmation the open RPC still has its own timeout', async () => {
  const answer = deferred();
  const h = harness({ confirm: () => answer.promise, open: () => new Promise(() => {}), timeoutMs: TIMEOUT_MS });
  h.click('C:/work/app.exe');
  await untilExpired();
  assert.equal(h.errors.length, 0, 'still waiting for the human');
  answer.resolve(true);
  await untilExpired();
  assert.equal(h.errors.length, 1);
  assert.match(h.errors[0], /超时/);
  h.cleanup();
});

test('a stuck openTarget times out after the target list has resolved', async () => {
  const desktop = { platform: 'win32', editor: {
    listTargets: async () => [{ id: 'explorer', kind: 'file-manager' }],
    openTarget: () => new Promise(() => {}),
  } };
  const h = harness({ desktop, timeoutMs: TIMEOUT_MS,
    resolve: path => ({ exists: true, path, directory: 'C:\\work', kind: 'file' }) });
  h.click('C:/work/report.md', { ctrlKey: true });
  await untilExpired();
  assert.equal(h.errors.length, 1);
  assert.match(h.errors[0], /超时/);
  h.cleanup();
});

test('a Ctrl+click whose target list arrives after the timeout does not reveal', async () => {
  const slow = deferred();
  const reveals = [];
  const desktop = { platform: 'win32', editor: {
    listTargets: () => slow.promise,
    openTarget: async input => { reveals.push(input); },
  } };
  const h = harness({ desktop, timeoutMs: TIMEOUT_MS,
    resolve: path => ({ exists: true, path, directory: 'C:\\work', kind: 'file' }) });
  h.click('C:/work/report.md', { ctrlKey: true });
  await untilExpired();
  assert.equal(h.errors.length, 1); assert.match(h.errors[0], /超时/);
  slow.resolve([{ id: 'explorer', kind: 'file-manager' }]);
  await FLUSH();
  assert.deepEqual(reveals, [], 'a late target list must not open the file manager');
  h.cleanup();
});

test('a path that resolves after the plugin was disabled is not opened or replayed', async () => {
  for (const late of [{ exists: true, path: 'C:\\one', directory: 'C:\\one', kind: 'directory' },
    { exists: false, path: 'C:\\one', code: 'ENOENT' }]) {
    const slow = deferred();
    const h = harness({ resolve: () => slow.promise });
    h.click('C:/one');
    await settled();
    h.cleanup();
    slow.resolve(late);
    await FLUSH();
    assert.deepEqual(h.opens, [], 'disabled: nothing is opened');
    assert.deepEqual(h.replays, [], 'disabled: nothing is replayed');
    assert.deepEqual(h.errors, [], 'disabled: no notice after unloading');
  }
});

test('local failures surface as an error dialog', async () => {
  const h = harness({ resolve: async () => { throw new Error('目录或文件不存在，或无法访问（EACCES）'); } });
  h.click('C:/missing'); await settled();
  assert.match(h.errors[0], /无法用系统默认程序打开/);
  assert.match(h.errors[0], /EACCES/);
  h.cleanup();
});

test('disabling the plugin during the confirmation cancels the pending open', async () => {
  let finish;
  const h = harness({ confirm: () => new Promise(resolve => { finish = resolve; }) });
  h.click('C:/work/app.exe');
  await settled();
  h.cleanup();
  finish(true); await settled();
  assert.deepEqual(h.opens, []);
});

test('browser and non-Windows clients do not register a handler', () => {
  for (const desktop of [undefined, { platform: 'darwin', editor: {} }]) {
    installClickExplorer({
      openPath: async () => { throw new Error('unused'); },
      resolvePath: async () => { throw new Error('unused'); },
    }, {
      document: { addEventListener() { assert.fail('must not register'); } }, desktop,
      showError() {}, confirm: async () => true,
    })();
  }
});

test('only code-executing extensions require confirmation', () => {
  for (const path of ['C:\\a\\setup.exe', 'C:\\a\\run.cmd', 'C:\\a\\link.lnk', 'C:\\a\\script.ps1']) {
    assert.equal(isExecutablePath(path), true, path);
  }
  for (const path of ['C:\\a\\report.md', 'C:\\a\\archive.zip', 'C:\\a\\no-extension', 'C:\\a\\.env']) {
    assert.equal(isExecutablePath(path), false, path);
  }
});

// ---- D-CCE-02: stemless executable dotfiles trigger the same confirmation ----

test('stemless executable dotfiles are executables; non-listed dotfiles are not', () => {
  for (const path of ['E:\\evil\\.bat', 'E:\\evil\\.exe', 'E:\\evil\\.ps1', 'E:\\evil\\.cmd', 'E:/evil/.vbs', 'E:\\evil\\.BAT']) {
    assert.equal(isExecutablePath(path), true, path);
  }
  for (const path of ['E:\\evil\\.gitignore', 'E:\\evil\\.env', 'E:\\evil\\.md', 'E:\\evil\\.']) {
    assert.equal(isExecutablePath(path), false, path);
  }
});

test('a stemless executable dotfile asks before opening and carries the confirmed flag', async () => {
  const h = harness({ confirm: () => true });
  h.click('E:/evil/.bat'); await settled();
  assert.equal(h.asks.length, 1, 'the anti-misclick confirmation fires for .bat');
  assert.deepEqual(h.opens, ['E:\\evil\\.bat']);
  assert.deepEqual(h.confirmations, [true]);
  h.cleanup();
  const declined = harness({ confirm: () => false });
  declined.click('E:/evil/.ps1'); await settled();
  assert.equal(declined.asks.length, 1);
  assert.deepEqual(declined.opens, [], 'a declined confirmation never opens the dotfile');
  declined.cleanup();
});

test('trailing dots and spaces never hide an executable extension', () => {
  // Win32 drops these before opening, so the guard must see setup.exe in all
  // of them; otherwise `setup.exe.` would launch without confirmation.
  for (const path of [
    'C:\\a\\setup.exe.', 'C:\\a\\setup.exe ', 'C:\\a\\setup.exe. . ',
    'C:\\a\\foo .cmd.', 'C:\\a\\run.ps1 ..', 'C:\\a\\setup.EXE.',
  ]) {
    assert.equal(isExecutablePath(path), true, path);
  }
  assert.equal(isExecutablePath('C:\\a\\app.exe.txt.'), false, 'the last real extension still decides');
  assert.equal(isExecutablePath('C:\\a\\report.md.'), false);
});

function withMappings(initial) {
  let push;
  const state = { stopped: 0 };
  const actions = {
    watchMappings(onChange) { push = onChange; if (initial) onChange(initial); return () => { state.stopped++; }; },
  };
  return { actions, state, push: (next) => push(next) };
}

test('Linux paths open through the mapped Windows path once mappings arrive', async () => {
  const m = withMappings();
  const h = harness({ actions: m.actions });
  const before = h.click('/e/work/a.md');
  assert.equal(before.prevented, false, 'no mappings yet: Paseo keeps the link');

  m.push([{ linux: '/e/', windows: 'E:\\' }]);
  const after = h.click('/e/work/%E4%B8%AD%E6%96%87.md:3');
  await settled();
  assert.equal(after.prevented, true);
  assert.deepEqual(h.opens, ['E:\\work\\中文.md']);

  const unmapped = h.click('/home/user/a.md');
  assert.equal(unmapped.prevented, false, 'unmapped Linux paths stay with Paseo');
  h.cleanup();
  assert.equal(m.state.stopped, 1, 'cleanup stops the mapping subscription');
});

test('Ctrl+click on a mapped Linux path reveals the Windows file', async () => {
  const m = withMappings([{ linux: '/e/', windows: 'E:\\' }]);
  const h = harness({ actions: m.actions, resolve: path => ({ exists: true, path, directory: 'E:\\work', kind: 'file' }) });
  h.click('file:///e/work/report.md', { ctrlKey: true });
  await settled();
  assert.deepEqual(h.requests, ['E:\\work\\report.md']);
  assert.deepEqual(h.reveals, [{ editorId: 'explorer', workspacePath: 'E:\\work', filePath: 'E:\\work\\report.md' }]);
  h.cleanup();
});

test('a missing mapped file on plain click is replayed to Paseo without error', async () => {
  const m = withMappings([{ linux: '/e/', windows: 'E:\\' }]);
  const h = harness({ actions: m.actions, resolve: path => ({ exists: false, path, code: 'ENOENT' }) });
  h.click('/e/gone.md'); await settled();
  assert.equal(h.errors.length, 0);
  assert.deepEqual(h.opens, []);
  assert.equal(h.replays.length, 1);
  h.cleanup();
});

test('plain click on a missing executable replays to Paseo without confirmation', async () => {
  const h = harness({ resolve: path => ({ exists: false, path, code: 'ENOENT' }) });
  h.click('C:/remote/app.exe'); await settled();
  assert.equal(h.asks.length, 0);
  assert.deepEqual(h.opens, []);
  assert.equal(h.replays.length, 1);
  h.cleanup();
});

test('plain click on an existing mapped Linux path with line range opens locally', async () => {
  const m = withMappings([{ linux: '/e/', windows: 'E:\\' }]);
  const h = harness({ actions: m.actions, resolve: path => ({ exists: true, path, directory: 'E:\\work', kind: 'file' }) });
  h.click('/e/work/report.md:10-20'); await settled();
  assert.deepEqual(h.requests, ['E:\\work\\report.md']);
  assert.deepEqual(h.opens, ['E:\\work\\report.md']);
  assert.equal(h.replays.length, 0);
  h.cleanup();
});

test('Ctrl+click on a missing local file shows error and does not replay', async () => {
  const h = harness({ resolve: path => ({ exists: false, path, code: 'ENOENT' }) });
  h.click('C:/missing/report.md', { ctrlKey: true }); await settled();
  assert.equal(h.replays.length, 0);
  assert.equal(h.errors.length, 1);
  assert.match(h.errors[0], /无法在文件管理器中定位/);
  assert.match(h.errors[0], /ENOENT/);
  h.cleanup();
});

// ---------------------------------------------------------------------------
// Linux mappings are confined to the message area
// ---------------------------------------------------------------------------

test('the default message-area selector depends only on data-message-id', () => {
  // The current 0.22.4 renderer sets data-message-id on every chat row
  // container (as it has since 0.20.3); data-message-text is only ever queried
  // by the host, never assigned, so relying on it would be a phantom
  // dependency (CC-R2-P2-2).
  assert.equal(DEFAULT_MESSAGE_LINK_SELECTOR, '[data-message-id]');
});

test('a site-relative link outside the message area is never treated as a mapped Linux path', async () => {
  const m = withMappings([{ linux: '/e/', windows: 'E:\\' }]);
  // `/e/settings` is the app's own route; only its prefix matches the mapping.
  const outside = harness({ actions: m.actions, inMessage: false,
    resolve: path => ({ exists: true, path, directory: 'E:\\settings', kind: 'directory' }) });
  for (const mods of [{}, { ctrlKey: true }]) {
    const event = outside.click('/e/settings', mods);
    assert.equal(event.prevented, false, 'the app keeps its own navigation');
    assert.equal(event.stopped, false);
  }
  await settled();
  assert.deepEqual(outside.requests, []);
  assert.deepEqual(outside.opens, []);
  assert.deepEqual(outside.replays, []);
  assert.deepEqual(outside.errors, []);
  outside.cleanup();

  // The same href inside a message is conversation content and is translated.
  const inside = harness({ actions: m.actions, resolve: path => ({ exists: true, path, directory: 'E:\\work', kind: 'file' }) });
  inside.click('/e/work/a.md', { ctrlKey: true }); await settled();
  assert.deepEqual(inside.requests, ['E:\\work\\a.md']);
  inside.cleanup();
});

test('drive and file:/// links keep working outside the message area', async () => {
  const outside = harness({ inMessage: false });
  outside.click('C:/work/a.md'); await settled();
  outside.click('file:///E:/work/b.md'); await settled();
  assert.deepEqual(outside.opens, ['C:\\work\\a.md', 'E:\\work\\b.md']);
  outside.cleanup();
});

test('the message area selector is injectable', async () => {
  const m = withMappings([{ linux: '/e/', windows: 'E:\\' }]);
  // A custom marker: the anchor only matches when the selector names it.
  const h = harness({ actions: m.actions, messageLinkSelector: '[data-conversation]',
    resolve: path => ({ exists: true, path, directory: 'E:\\work', kind: 'file' }) });
  h.click('/e/work/a.md', { ctrlKey: true }); await settled();
  assert.deepEqual(h.requests, [], 'the default marker does not satisfy the custom selector');
  h.cleanup();
});

// ---------------------------------------------------------------------------
// Executable file types
// ---------------------------------------------------------------------------

test('interpreter scripts and installers ask for confirmation like Windows scripts', () => {
  const added = ['py', 'pyw', 'pyz', 'wsb', 'scf', 'appref-ms', 'application', 'appx', 'appxbundle', 'msix', 'msixbundle', 'appinstaller'];
  for (const ext of added) {
    assert.equal(isExecutablePath(`C:\\tools\\setup.${ext}`), true, ext);
    assert.equal(isExecutablePath(`C:\\tools/SETUP.${ext.toUpperCase()}`), true, `${ext} (case)`);
  }
  for (const path of ['C:\\a\\report.md', 'C:\\a\\notes.txt', 'C:\\a\\image.png', 'C:\\a\\archive.zip', 'C:\\a\\data.json', 'C:\\a\\no-extension', 'C:\\a\\.env']) {
    assert.equal(isExecutablePath(path), false, path);
  }
  assert.equal(isExecutablePath('C:\\a\\app.exe.txt'), false, 'the last extension decides');
});

test('macro-enabled Office documents ask before they are handed to the default program', () => {
  for (const ext of ['docm', 'dotm', 'xlsm', 'xltm', 'xlam', 'pptm', 'potm', 'ppam', 'sldm', 'xlsb']) {
    assert.equal(isExecutablePath(`C:\\docs\\budget.${ext}`), true, ext);
    assert.equal(isExecutablePath(`C:\\docs/BUDGET.${ext.toUpperCase()}`), true, `${ext} (case)`);
  }
  for (const path of ['C:\\docs\\report.docx', 'C:\\docs\\budget.xlsx', 'C:\\docs\\slides.pptx']) {
    assert.equal(isExecutablePath(path), false, `${path} cannot carry macros and must open directly`);
  }
  // Legacy binary formats CAN carry VBA; opening them directly is an explicit
  // user decision (Office Trust Center owns their macro policy), not a claim
  // that they cannot carry macros.
  for (const path of ['C:\\docs\\old.doc', 'C:\\docs\\old.xls', 'C:\\docs\\old.ppt', 'C:\\docs\\old.dot', 'C:\\docs\\old.xlt', 'C:\\docs\\old.pot', 'C:\\docs\\addin.xla', 'C:\\docs\\addin.ppa']) {
    assert.equal(isExecutablePath(path), false, `${path} is a legacy binary Office format intentionally opened directly without plugin confirmation`);
  }
  assert.equal(isExecutablePath('C:\\docs\\report.docx.exe'), true, 'the last extension still decides');
});

test('a mapped Python script asks before it is handed to the default program', async () => {
  const m = withMappings([{ linux: '/e/', windows: 'E:\\' }]);
  const h = harness({ actions: m.actions, resolve: path => ({ exists: true, path, directory: 'E:\\work', kind: 'file' }) });
  h.click('/e/work/deploy.py'); await settled();
  assert.equal(h.asks.length, 1);
  assert.match(h.asks[0], /E:\\work\\deploy\.py/);
  assert.deepEqual(h.opens, ['E:\\work\\deploy.py']);
  h.cleanup();
});

test('resolvePath throwing a real local error shows error and does not replay', async () => {
  const h = harness({ resolve: async () => { throw new Error('目录或文件不存在，或无法访问（EACCES）：C:\\secret'); } });
  h.click('C:/secret'); await settled();
  assert.equal(h.replays.length, 0);
  assert.equal(h.errors.length, 1);
  assert.match(h.errors[0], /无法用系统默认程序打开/);
  assert.match(h.errors[0], /EACCES/);
  h.cleanup();
});

test('only a confirmed executable open tells the backend it was confirmed', async () => {
  const h = harness({ confirm: () => true });
  h.click('C:/work/app.exe'); await settled();
  h.click('C:/work/report.md'); await settled();
  assert.deepEqual(h.opens, ['C:\\work\\app.exe', 'C:\\work\\report.md']);
  assert.deepEqual(h.confirmations, [true, false]);
  h.cleanup();
});

test('help files, Excel add-ins, setup scripts and script components need confirmation too', () => {
  for (const ext of ['chm', 'xll', 'inf', 'sct', 'wsc', 'settingcontent-ms', 'diagcab', 'vb', 'ws', 'gadget', 'msu']) {
    assert.equal(isExecutablePath(`C:\\tools\\setup.${ext}`), true, ext);
  }
  assert.equal(isExecutablePath('C:/tools/setup.exe'), true, 'forward slashes');
  assert.equal(isExecutablePath('C:\\tools.exe\\notes.txt'), false, 'only the last path component counts');
});
