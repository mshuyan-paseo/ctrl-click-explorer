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
import { sanitizeUiError, sanitizeUiLogLine } from '../shared/ui-error.ts';
import { sanitizeLogLine } from '../server/log-sanitize.ts';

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

function uiHarness({ resolve, open, mappings = [] }) {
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
    ...(mappings.length ? { watchMappings(onChange) { onChange(mappings); return () => {}; } } : {}),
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

test('D144-CE-02: Ctrl+click missing-file toast shows the clicked target path with spaces/apostrophe and keeps ENOENT', async () => {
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
    // D146-N ruling: the user's own clicked/mapped target path is visible UI
    // context on this local desktop surface and must stay raw so the user can
    // tell which file failed. It is NOT an external error reason.
    assert.ok(message.includes(`：${missing}`), `clicked target path shown raw: ${message}`);
    assert.ok(!message.includes('~') && !message.includes('[路径已隐藏]'), `target path must not be replaced by a placeholder: ${message}`);
  } finally {
    h.cleanup();
  }
});

test('D144-CE-03: open-failure toast hides spaced/apostrophe paths, an email and a PGPASSWORD value in the external reason but keeps the failure reason', async () => {
  const h = uiHarness({
    resolve: () => ({ exists: true, path: 'C:\\work\\report.md', directory: 'C:\\work', kind: 'file', realPath: 'C:\\work\\report.md', decision: 'direct', reason: 'known-inert' }),
    open: async () => {
      throw new Error("failed to launch C:\\Program Files (x86)\\Secret App\\bin\\run.exe now; custom failure at 'C:\\Users\\O'Brien\\My Docs\\annual report.txt'; contact leaked.person@example.invalid; PGPASSWORD=syntheticPGPASS789 rejected");
    },
  });
  try {
    h.click('C:/work/report.md');
    await settled();
    assert.equal(h.errors.length, 1, 'one real showError call');
    const message = h.errors[0];
    assert.ok(message.includes('无法用系统默认程序打开'), `title kept: ${message}`);
    assert.ok(message.includes('failed to launch'), `failure reason kept: ${message}`);
    // R98 母版把分号续接的空格路径并入同一隐私跨度："custom failure at " 紧夹在
    // C:\Program Files (x86)\… 与主目录 O'Brien 路径之间，随跨度一起隐去（首段 [路径已隐藏]、主目录 ~）。
    assert.ok(message.includes('[路径已隐藏]'), `R98 path-span placeholder kept: ${message}`);
    assert.ok(message.includes("'~'"), `R98 home path collapses to ~ inside the absorbed span: ${message}`);
    assert.ok(!message.includes('custom failure at'), `R98 absorbs the path-sandwiched continuation instead of keeping it verbatim: ${message}`);
    assert.ok(message.includes('rejected'), `tail reason kept: ${message}`);
    assert.ok(message.includes('PGPASSWORD=[REDACTED]'), `key kept with redacted value: ${message}`);
    assert.ok(message.includes('contact'), `surrounding reason text kept: ${message}`);
    assert.ok(message.includes('[邮箱已隐藏]'), `email redacted with placeholder: ${message}`);
    assert.ok(message.includes('目标路径：C:\\work\\report.md\n'), `R139 C1: clicked local target stays visible raw on its own line: ${message}`);
    // The external reason still goes through sanitizeUiError: other absolute
    // paths, email and prefix-glued credentials must stay invisible.
    for (const forbidden of ['Program Files', 'x86', 'Secret App', 'run.exe', "O'Brien", 'My Docs', 'annual report.txt', 'leaked.person@example.invalid', 'syntheticPGPASS789', 'C:\\Program Files', 'C:\\Users\\']) {
      assert.ok(!message.includes(forbidden), `UI toast must not leak ${forbidden}: ${message}`);
    }
  } finally {
    h.cleanup();
  }

  // R98 对照正控：同一真实 open-failure 出口，独立、未夹在路径跨度之间的诊断正文保持原文与首尾。
  const control = uiHarness({
    resolve: () => ({ exists: true, path: 'C:\\work\\report.md', directory: 'C:\\work', kind: 'file', realPath: 'C:\\work\\report.md', decision: 'direct', reason: 'known-inert' }),
    open: async () => { throw new Error('custom failure at step 4; rejected'); },
  });
  try {
    control.click('C:/work/report.md');
    await settled();
    assert.equal(control.errors.length, 1, 'one real showError call in R98 control');
    const controlMessage = control.errors[0];
    assert.ok(controlMessage.includes('无法用系统默认程序打开'), `control title kept: ${controlMessage}`);
    assert.ok(controlMessage.includes('custom failure at step 4; rejected'), `R98 keeps standalone diagnostic verbatim: ${controlMessage}`);
  } finally {
    control.cleanup();
  }
});

test('D146-CE-01: mapped-path failures show both the clicked Linux path and mapped Windows path, while external other paths/email/credentials stay hidden', async () => {
  const mappings = [{ linux: '/e/', windows: 'E:\\' }];
  const externalReason = "启动失败：failed to open C:\\Program Files (x86)\\Secret App\\bin\\run.exe; backup 'C:\\Users\\O'Brien\\My Docs\\annual report.txt'; contact leaked.person@example.invalid; PGPASSWORD=syntheticPGPASS789 denied";
  const opened = uiHarness({
    mappings,
    resolve: (path) => ({ exists: true, path, directory: 'E:\\work', kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' }),
    open: async () => { throw new Error(externalReason); },
  });
  try {
    opened.click('/e/work/secret-draft.md');
    await settled();
    assert.equal(opened.errors.length, 1, 'one real showError call');
    const message = opened.errors[0];
    assert.ok(message.includes('无法用系统默认程序打开'), `title kept: ${message}`);
    // D146-N ruling: mapping before/after paths are functional visible context.
    const origin = '链接中的 Linux 路径 /e/work/secret-draft.md 按“Linux 路径映射”设置换算为 E:\\work\\secret-draft.md；如果本机位置不同，请在设置中调整映射。';
    assert.ok(message.includes(origin), `both mapped paths and guidance shown raw: ${message}`);
    assert.ok(message.includes('/e/work/secret-draft.md') && message.includes('E:\\work\\secret-draft.md'), `before/after paths visible: ${message}`);
    // Only the external error reason is funneled.
    for (const marker of ['启动失败', 'failed to open', 'backup', 'contact', 'denied', '[路径已隐藏]', '~', '[邮箱已隐藏]', 'PGPASSWORD=[REDACTED]']) {
      assert.ok(message.includes(marker), `external reason keeps/redacts ${marker}: ${message}`);
    }
    for (const forbidden of ['Program Files', 'x86', 'Secret App', 'run.exe', "O'Brien", 'My Docs', 'annual report.txt', 'leaked.person@example.invalid', 'syntheticPGPASS789']) {
      assert.ok(!message.includes(forbidden), `external reason must not leak ${forbidden}: ${message}`);
    }
  } finally {
    opened.cleanup();
  }

  // The missing-file (Ctrl+click) branch also shows the mapping pair raw.
  const missing = uiHarness({
    mappings,
    resolve: (path) => ({ exists: false, path, code: 'ENOENT' }),
  });
  try {
    missing.click('/e/work/gone.md', { ctrlKey: true });
    await settled();
    assert.equal(missing.errors.length, 1, 'one real showError call');
    const message = missing.errors[0];
    assert.ok(message.includes('无法在文件管理器中定位') && message.includes('ENOENT'), `title/code kept: ${message}`);
    assert.ok(message.includes('链接中的 Linux 路径 /e/work/gone.md 按“Linux 路径映射”设置换算为 E:\\work\\gone.md；如果本机位置不同，请在设置中调整映射。'), `mapping pair shown raw: ${message}`);
    assert.ok(!message.includes('~') && !message.includes('[路径已隐藏]'), `no placeholder hides the mapping paths: ${message}`);
  } finally {
    missing.cleanup();
  }
});

// Dispatch 207-D (CCE-03/X-01): the production error/log funnels already opt
// into generic email redaction; lock that down with ordinary addresses so a
// future edit to the shared configuration cannot silently expose them.
test('207-D CCE-03: production sanitizeUiError and sanitizeUiLogLine redact ordinary email addresses', () => {
  const cases = [
    ['git config user.email failed for alice@example.com', 'git config user.email failed for [邮箱已隐藏]'],
    ['contact bob.smith+tag@corp.example.org: note', 'contact [邮箱已隐藏]: note'],
    ['plain alice@example.com here', 'plain [邮箱已隐藏] here'],
  ];
  for (const [input, expected] of cases) {
    for (const [name, funnel] of [['sanitizeUiError', sanitizeUiError], ['sanitizeUiLogLine', sanitizeUiLogLine], ['sanitizeLogLine', sanitizeLogLine]]) {
      const out = funnel(input);
      assert.equal(out, expected, `${name} redacts the ordinary address and keeps the surrounding reason`);
      assert.ok(!out.includes('alice@example.com') && !out.includes('bob.smith+tag@corp.example.org') && !out.includes('@'), `${name} keeps no email fragment: ${out}`);
    }
  }
  // Combined private context: an ordinary address next to another home path
  // stays hidden while the diagnostic placeholder remains readable.
  const out = sanitizeUiError('upload rejected for first.last@example.com while saving C:\\Users\\alice\\report.txt');
  assert.ok(out.includes('[邮箱已隐藏]'), `email placeholder present: ${out}`);
  assert.ok(!out.includes('first.last@example.com') && !out.includes('example.com'), `ordinary email must not leak: ${out}`);
  assert.ok(!out.includes('C:\\Users\\alice') && !out.includes('report.txt'), `path still hidden alongside email: ${out}`);
});
