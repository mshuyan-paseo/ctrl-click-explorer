/**
 * Dispatch 224-B: CCE-01 (Windows 8.3 short-name executable/macro guard) and CCE-02
 * (bounded sanitized UI error / final prompt). Real NTFS short-name fixture on Windows.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, win32 } from 'node:path';
import { test } from 'node:test';
import { installClickExplorer } from '../client/gesture.ts';
import { openLocalPathWithDeps } from '../server/open-path.ts';
import { probeLocalPath } from '../server/local-path.ts';
import { resolveLocalPath } from '../shared/resolve-path.ts';
import { sanitizeUiError } from '../shared/ui-error.ts';

const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：server/local-path.ts 在非 win32 平台直接拒绝本地路径';

function shortPathOf(longPath) {
  const escaped = longPath.replace(/'/g, "''");
  const script = `(New-Object -ComObject Scripting.FileSystemObject).GetFile('${escaped}').ShortPath`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
}

async function withTempDir(run) {
  const dir = mkdtempSync(join(tmpdir(), 'paseo-cce-224b-'));
  try {
    return await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function clickHarness(options = {}) {
  let handler;
  const opens = [];
  const confirmations = [];
  const asks = [];
  const errors = [];
  const doc = {
    addEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); handler = fn; },
    removeEventListener(name, fn, capture) { assert.equal(handler, fn); assert.equal(capture, true); handler = undefined; },
  };
  const desktop = { platform: 'win32', editor: {} };
  const surface = {
    document: doc,
    desktop,
    showError: (message) => errors.push(message),
    confirm: async (message) => {
      asks.push(message);
      return options.confirm ? options.confirm(message) : true;
    },
    replayClick: () => {},
  };
  const cleanup = installClickExplorer({
    openPath: async (path, confirmed) => {
      opens.push(path);
      confirmations.push(confirmed === true);
      if (options.openError) throw options.openError;
    },
    resolvePath: async (path) => options.resolve(path),
  }, surface);
  const anchor = (href) => ({
    getAttribute: () => href,
    isConnected: true,
    closest: (selector) => selector === 'a[href]' ? anchor(href) : { 'data-message-id': 'm1' },
  });
  const click = (href) => {
    const event = {
      isTrusted: true, button: 0, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      target: { closest: (selector) => selector === 'a[href]' ? anchor(href) : { 'data-message-id': 'm1' } },
      preventDefault() {}, stopImmediatePropagation() {},
    };
    handler?.(event);
  };
  return { opens, confirmations, asks, errors, click, cleanup };
}

const settled = () => new Promise((resolve) => setImmediate(resolve));

test('CCE-01 224-B: real NTFS 8.3 short name of a macro-enabled document requires confirmation on both resolve and open', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const longPath = join(dir, 'macro-enabled-document.docm');
    writeFileSync(longPath, 'synthetic macro fixture');
    const longReal = realpathSync.native(longPath);
    const shortPath = shortPathOf(longReal);
    const shortBase = basename(shortPath);
    assert.match(shortBase, /~\d/, `this volume must expose a real 8.3 alias, got ${shortBase}`);
    assert.notEqual(shortBase.toLowerCase(), basename(longReal).toLowerCase());
    // The literal short extension is a legacy format intentionally NOT on the executable list.
    assert.equal(win32.extname(shortBase).toLowerCase(), '.doc');

    const probed = await probeLocalPath({ path: shortPath });
    assert.equal(probed.exists, true);
    assert.equal(probed.kind, 'file');
    assert.equal(probed.path, win32.normalize(shortPath), 'the returned/opened path stays the literal short name');
    assert.equal(probed.executable, true, 'the real long target .docm makes the alias executable/macro-guarded');
    assert.ok(probed.realPath, 'resolve exposes the real long path for the confirmation text');
    assert.equal(basename(probed.realPath).toLowerCase(), basename(longReal).toLowerCase());
    // The RPC output contract carries the judgement and the real path.
    const parsed = resolveLocalPath.output.parse(probed);
    assert.equal(parsed.executable, true);
    assert.equal(parsed.realPath, probed.realPath);
    assert.equal(parsed.path, probed.path);

    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
    await assert.rejects(openLocalPathWithDeps({ path: shortPath }, deps), /需要先在界面中确认/);
    assert.deepEqual(launched, [], 'an unconfirmed short-name macro document never launches');
    const opened = await openLocalPathWithDeps({ path: shortPath, confirmed: true }, deps);
    assert.deepEqual(opened, { path: win32.normalize(shortPath), kind: 'file' });
    assert.deepEqual(launched, [`file:${win32.normalize(shortPath)}`], 'the server opens the literal short path, never the resolved long target');
  });
});

test('CCE-01 224-B: real path executable also triggers when the literal path is not executable, and the real filename is shown', async () => {
  const h = clickHarness({
    resolve: () => ({
      exists: true,
      path: 'C:\\work\\MACRO~1.DOC',
      directory: 'C:\\work',
      kind: 'file',
      executable: true,
      realPath: 'C:\\work\\macro-enabled-document.docm',
    }),
  });
  h.click('C:/work/MACRO~1.DOC');
  await settled();
  assert.equal(h.asks.length, 1, 'the client asks because the server resolve marked the real target executable');
  assert.ok(h.asks[0].includes('macro-enabled-document.docm'), `confirmation shows the real long file name: ${h.asks[0]}`);
  assert.deepEqual(h.opens, ['C:\\work\\MACRO~1.DOC'], 'the actual opened path is unchanged');
  assert.deepEqual(h.confirmations, [true]);
  h.cleanup();
});

test('CCE-01 224-B: cancelling the short-name confirmation never opens anything', async () => {
  const h = clickHarness({
    confirm: () => false,
    resolve: () => ({
      exists: true,
      path: 'C:\\work\\MACRO~1.DOC',
      directory: 'C:\\work',
      kind: 'file',
      executable: true,
      realPath: 'C:\\work\\macro-enabled-document.docm',
    }),
  });
  h.click('C:/work/MACRO~1.DOC');
  await settled();
  assert.equal(h.asks.length, 1);
  assert.deepEqual(h.opens, []);
  assert.deepEqual(h.confirmations, []);
  h.cleanup();
});

test('CCE-01 224-B: when realpath.native cannot resolve the target, a short-name-like basename (contains ~digits) still requires confirmation', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const suspicious = join(dir, 'MACRO~1.DOC');
    const normal = join(dir, 'report.txt');
    writeFileSync(suspicious, 'synthetic');
    writeFileSync(normal, 'synthetic');
    const failingRealpath = async () => { throw Object.assign(new Error('realpath unavailable'), { code: 'EACCES' }); };
    const suspectProbe = await probeLocalPath({ path: suspicious }, { realpathNative: failingRealpath });
    assert.equal(suspectProbe.exists, true);
    assert.equal(suspectProbe.executable, true, 'short-name heuristic requires confirmation when the real path cannot be obtained');
    assert.equal(suspectProbe.realPath, null);
    const launched = [];
    const deps = { launch: async (path) => { launched.push(path); }, realpathNative: failingRealpath };
    await assert.rejects(openLocalPathWithDeps({ path: suspicious }, deps), /需要先在界面中确认/);
    assert.deepEqual(launched, []);

    const normalProbe = await probeLocalPath({ path: normal }, { realpathNative: failingRealpath });
    assert.equal(normalProbe.exists, true);
    assert.equal(normalProbe.executable, false, 'a normal non-executable name without ~digits is not over-confirmed');
    assert.equal(normalProbe.realPath, null);
    const normalOpened = await openLocalPathWithDeps({ path: normal }, deps);
    assert.deepEqual(normalOpened, { path: normal, kind: 'file' });
    assert.deepEqual(launched, [normal]);
  });
});

test('CCE-01 224-B: literal executable remains guarded even if the resolved real path is not executable', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const literalExe = join(dir, 'literal-tool.exe');
    writeFileSync(literalExe, 'synthetic');
    const probe = await probeLocalPath({ path: literalExe }, { realpathNative: async () => join(dir, 'notes.txt') });
    assert.equal(probe.executable, true, 'literal executable extension alone requires confirmation');
    assert.equal(probe.realPath, join(dir, 'notes.txt'));
    const launched = [];
    const deps = { launch: async (path) => { launched.push(path); } };
    await assert.rejects(openLocalPathWithDeps({ path: literalExe }, deps), /需要先在界面中确认/);
    assert.deepEqual(launched, []);
  });
});

// ---------------------------------------------------------------------------
// CCE-02: sanitized UI errors and final prompt text are bounded.
// ---------------------------------------------------------------------------

const MARKER = '…[truncated]';

test('CCE-02 224-B: sanitizeUiError redacts first then truncates neutral external reasons to <= 1000 chars with a truncation marker', () => {
  const huge = 'diagnostic '.repeat(5000);
  const out = sanitizeUiError(huge);
  assert.ok(out.length <= 1000, `length must be <= 1000, got ${out.length}`);
  assert.ok(out.startsWith('diagnostic diagnostic'), 'the prefix is preserved');
  assert.ok(out.endsWith(MARKER), `a truncation marker is present at the tail: ${out.slice(-30)}`);

  // The email starts just before the 1000-char cap: redacting first shrinks it to the
  // placeholder whole; truncating first would slice mid-address and leak fragments.
  const withEmailAtBoundary = `${'word '.repeat(194)}alice@example.com ${'tail '.repeat(500)}`;
  const redacted = sanitizeUiError(withEmailAtBoundary);
  assert.ok(redacted.length <= 1000, `length with email: ${redacted.length}`);
  for (const token of ['alice', 'example', '@example', 'alice@']) {
    assert.ok(!redacted.toLowerCase().includes(token), `no email fragment ${token} across the cap: ${redacted.slice(950)}`);
  }
  assert.ok(redacted.includes('[邮箱已隐藏]'), 'redaction still happens before truncation');
  assert.equal(sanitizeUiError(redacted), redacted, 'the bounded funnel is idempotent');

  const short = 'neutral failure detail';
  assert.equal(sanitizeUiError(short), short, 'short text is unchanged');
});

test('CCE-02 224-B: installClickExplorer final toast message stays bounded and keeps the fixed title + marker for a huge external reason', async () => {
  const h = clickHarness({
    openError: new Error('diagnostic '.repeat(5000)),
    resolve: (path) => ({ exists: true, path, directory: 'C:\\work', kind: 'file' }),
  });
  h.click('C:/work/report.txt');
  await settled();
  assert.equal(h.errors.length, 1);
  const message = h.errors[0];
  assert.ok(message.startsWith('无法用系统默认程序打开\n'), 'fixed title preserved');
  assert.ok(message.length <= 1000, `final toast message must be bounded, got ${message.length}`);
  assert.ok(message.includes(MARKER), 'final message carries the truncation marker');
  h.cleanup();
});

test('CCE-02 224-B: the missing-target Ctrl+click prompt is bounded even for an extreme target path', async () => {
  const hugePath = `C:\\work\\${'segment-'.repeat(300)}report.md`;
  let handler;
  const errors = [];
  const cleanup = installClickExplorer({
    openPath: async () => { throw new Error('unused'); },
    resolvePath: async () => ({ exists: false, path: hugePath, code: 'ENOENT' }),
  }, {
    document: {
      addEventListener(name, fn) { assert.equal(name, 'click'); handler = fn; },
      removeEventListener() {},
    },
    desktop: { platform: 'win32', editor: {} },
    showError: (message) => errors.push(message),
    confirm: async () => true,
    replayClick: () => {},
  });
  assert.equal(typeof handler, 'function');
  const anchor = {
    getAttribute: () => hugePath,
    isConnected: true,
    closest: (selector) => selector === 'a[href]' ? anchor : { 'data-message-id': 'm1' },
  };
  const event = {
    isTrusted: true, button: 0, ctrlKey: true, altKey: false, metaKey: false, shiftKey: false,
    target: { closest: (selector) => selector === 'a[href]' ? anchor : { 'data-message-id': 'm1' } },
    preventDefault() {}, stopImmediatePropagation() {},
  };
  handler(event);
  await settled();
  assert.equal(errors.length, 1);
  assert.ok(errors[0].startsWith('无法在文件管理器中定位\n'), 'fixed title preserved');
  assert.ok(errors[0].length <= 1000, `final Ctrl+click prompt must be bounded, got ${errors[0].length}`);
  assert.ok(errors[0].includes(MARKER), 'final Ctrl+click prompt carries the truncation marker');
  cleanup();
});
