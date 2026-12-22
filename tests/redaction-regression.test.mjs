/**
 * D144-N end-to-end redaction regressions for ctrl-click-explorer.
 *
 * Every case starts at a REAL production exit (the contributed RPC handlers'
 * console.warn path, or installClickExplorer's injected showError surface) and
 * feeds the shapes the private regex pair could not hide: a path with spaces
 * and `Program Files (x86)`, a path containing an apostrophe, and an
 * environment-style credential whose sensitive word is glued to a prefix
 * (`PGPASSWORD=…`). The final log line / user-facing message must contain no
 * fragment of those sentinels while the diagnostic reason survives.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import contribute from '../index.server.ts';
import { installClickExplorer } from '../client/gesture.ts';

const settled = () => new Promise((resolve) => setImmediate(resolve));

test('D144-CE-01: real RPC failure logs hide spaced/apostrophe paths and prefixed credentials but keep the reason', async () => {
  const handlers = new Map();
  const server = {
    handle(contract, handler) { handlers.set(contract.name, handler); },
    registerSettings() { return { read: async () => ({ status: 'ready', values: { mappings: [] } }), subscribe: () => () => {} }; },
  };
  const dispose = contribute(server);
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => { warnings.push(args.map(String).join(' ')); };
  try {
    const resolve = handlers.get('local-path.resolve');
    // Unquoted path with an apostrophe, spaces and a trailing-dot segment: the
    // real server rejects it and traceErrors logs input.path + error.message.
    await assert.rejects(resolve({ path: "C:\\Users\\O'Brien\\Private Docs\\Annual Report.\\secret plan.txt" }));
    // Spaces plus parentheses in a non-home path.
    await assert.rejects(resolve({ path: 'C:\\Program Files (x86)\\Secret App\\bin\\run.exe.' }));
    // A prefix-glued env-style credential reaching the same log exit; the RPC
    // rejects because it is not a drive path, and traceErrors logs input.path.
    await assert.rejects(resolve({ path: 'PGPASSWORD=syntheticPGPASS123' }));
  } finally {
    console.warn = original;
    dispose();
  }
  assert.equal(warnings.length, 3, 'one warning per rejected RPC');
  const [apostropheLine, programFilesLine, credentialLine] = warnings;

  assert.ok(apostropheLine.startsWith('[rpc] resolve fail '), `diagnostic prefix kept: ${apostropheLine}`);
  assert.ok(apostropheLine.includes('路径段不得以点号或空格结尾'), `failure reason kept: ${apostropheLine}`);
  for (const forbidden of ["O'Brien", 'Private Docs', 'Annual Report', 'secret plan.txt', 'C:\\Users']) {
    assert.ok(!apostropheLine.includes(forbidden), `apostrophe path must not leak ${forbidden}: ${apostropheLine}`);
  }

  assert.ok(programFilesLine.startsWith('[rpc] resolve fail '), `diagnostic prefix kept: ${programFilesLine}`);
  assert.ok(programFilesLine.includes('已拒绝') || programFilesLine.includes('路径段不得'), `failure reason kept: ${programFilesLine}`);
  for (const forbidden of ['Program Files', 'x86', 'Secret App', 'run.exe', 'C:\\']) {
    assert.ok(!programFilesLine.includes(forbidden), `spaced path must not leak ${forbidden}: ${programFilesLine}`);
  }

  assert.ok(credentialLine.startsWith('[rpc] resolve fail PGPASSWORD='), `key and prefix kept: ${credentialLine}`);
  assert.ok(credentialLine.includes('需要 Windows 盘符开头的本地绝对路径'), `failure reason kept: ${credentialLine}`);
  assert.ok(credentialLine.includes('[REDACTED]'), `credential placeholder present: ${credentialLine}`);
  for (const forbidden of ['syntheticPGPASS123', 'PGPASSWORD=syntheticPGPASS123']) {
    assert.ok(!credentialLine.includes(forbidden), `prefixed credential must not leak ${forbidden}: ${credentialLine}`);
  }
  for (const line of warnings) {
    assert.ok(!line.includes('\n') && !line.includes('\r'), 'single line');
    assert.ok(line.length <= 800, `bounded: ${line.length}`);
  }
});

function uiHarness({ resolve, open }) {
  let handler;
  const errors = [];
  const doc = {
    addEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); handler = fn; },
    removeEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); assert.equal(handler, fn); handler = undefined; },
    defaultView: undefined,
  };
  const desktop = { platform: 'win32', editor: { listTargets: async () => [{ id: 'explorer', kind: 'file-manager' }], openTarget: async () => {} } };
  const cleanup = installClickExplorer({
    openPath: async (...args) => open?.(...args),
    resolvePath: async (path) => resolve(path),
  }, {
    document: doc, desktop,
    showError: (message) => errors.push(message),
    confirm: async () => true,
    replayClick: () => { throw new Error('must not replay'); },
  });
  const click = (href, overrides = {}) => {
    const anchor = { getAttribute: () => href, isConnected: true,
      closest: (selector) => selector === 'a[href]' ? anchor : { 'data-message-id': 'm1' } };
    handler({
      isTrusted: true, button: 0, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      target: anchor, preventDefault() {}, stopImmediatePropagation() {}, ...overrides,
    });
  };
  return { errors, click, cleanup };
}

test('D144-CE-02: Ctrl+click missing-file toast hides an apostrophe path with spaces and keeps ENOENT', async () => {
  const missing = "C:\\Users\\O'Brien\\Private Docs\\Annual Report.txt";
  const h = uiHarness({ resolve: () => ({ exists: false, path: missing, code: 'ENOENT' }) });
  try {
    h.click('C:/work/missing.txt', { ctrlKey: true });
    await settled();
    assert.equal(h.errors.length, 1, 'one real showError call');
    const message = h.errors[0];
    assert.ok(message.includes('无法在文件管理器中定位'), `title kept: ${message}`);
    assert.ok(message.includes('ENOENT'), `error code kept: ${message}`);
    assert.ok(message.includes('无法访问'), `failure reason kept: ${message}`);
    assert.ok(message.includes('~') || message.includes('[路径已隐藏]'), `path replaced by a placeholder: ${message}`);
    for (const forbidden of ["O'Brien", 'Private Docs', 'Annual Report.txt', 'C:\\Users']) {
      assert.ok(!message.includes(forbidden), `UI toast must not leak ${forbidden}: ${message}`);
    }
  } finally {
    h.cleanup();
  }
});

test('D144-CE-03: open-failure toast hides spaced/apostrophe paths and a PGPASSWORD value but keeps the failure reason', async () => {
  const h = uiHarness({
    resolve: () => ({ exists: true, path: 'C:\\work\\report.md', directory: 'C:\\work', kind: 'file' }),
    open: async () => {
      throw new Error("failed to launch C:\\Program Files (x86)\\Secret App\\bin\\run.exe now; custom failure at 'C:\\Users\\O'Brien\\My Docs\\annual report.txt'; PGPASSWORD=syntheticPGPASS789 rejected");
    },
  });
  try {
    h.click('C:/work/report.md');
    await settled();
    assert.equal(h.errors.length, 1, 'one real showError call');
    const message = h.errors[0];
    assert.ok(message.includes('无法用系统默认程序打开'), `title kept: ${message}`);
    assert.ok(message.includes('failed to launch'), `failure reason kept: ${message}`);
    assert.ok(message.includes('custom failure at'), `joined diagnostic kept: ${message}`);
    assert.ok(message.includes('rejected'), `tail reason kept: ${message}`);
    assert.ok(message.includes('PGPASSWORD=[REDACTED]'), `key kept with redacted value: ${message}`);
    for (const forbidden of ['Program Files', 'x86', 'Secret App', 'run.exe', "O'Brien", 'My Docs', 'annual report.txt', 'syntheticPGPASS789', 'C:\\']) {
      assert.ok(!message.includes(forbidden), `UI toast must not leak ${forbidden}: ${message}`);
    }
  } finally {
    h.cleanup();
  }
});
