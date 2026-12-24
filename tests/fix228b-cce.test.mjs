/**
 * Dispatch 228-B: CCE-F1..F5 (macro-format list parity, literal+real target
 * transparency, prioritized bounded UI notices, trailing-separator executable
 * fallback) — behaviour + real NTFS / symlink fixtures + docs alignment.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, win32 } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { installClickExplorer } from '../client/gesture.ts';
import { openLocalPathWithDeps } from '../server/open-path.ts';
import { probeLocalPath } from '../server/local-path.ts';
import { EXECUTABLE_EXTENSIONS, isExecutablePath } from '../shared/executable.ts';
import { MAX_UI_ERROR_CHARS, MAX_UI_MESSAGE_CHARS, sanitizeUiError } from '../shared/ui-error.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：server/local-path.ts 在非 win32 平台直接拒绝本地路径';
const MARKER = '…[truncated]';
const CONFIRM_TITLE = '将用系统默认程序打开可执行文件：';

function shortPathOf(realLongPath) {
  const escaped = realLongPath.replace(/'/g, "''");
  const script = `(New-Object -ComObject Scripting.FileSystemObject).GetFile('${escaped}').ShortPath`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
}

async function withTempDir(run) {
  const dir = mkdtempSync(join(tmpdir(), 'paseo-cce-228b-'));
  try {
    return await run(realpathSync.native(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};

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
  const actions = {
    openPath: async (path, confirmed) => {
      opens.push(path);
      confirmations.push(confirmed === true);
      if (options.openError) throw typeof options.openError === 'function' ? options.openError(path) : options.openError;
    },
    resolvePath: async (path) => options.resolve(path),
  };
  if (options.mappings) {
    actions.watchMappings = (onChange) => {
      onChange(options.mappings);
      return () => {};
    };
  }
  const cleanup = installClickExplorer(actions, surface);
  const anchor = (href) => ({
    getAttribute: () => href,
    isConnected: true,
    closest: (selector) => selector === 'a[href]' ? anchor(href) : { 'data-message-id': 'm1' },
  });
  const click = (href, { ctrlKey = false } = {}) => {
    const event = {
      isTrusted: true, button: 0, ctrlKey, altKey: false, metaKey: false, shiftKey: false,
      target: { closest: (selector) => selector === 'a[href]' ? anchor(href) : { 'data-message-id': 'm1' } },
      preventDefault() {}, stopImmediatePropagation() {},
    };
    handler?.(event);
  };
  return { opens, confirmations, asks, errors, click, cleanup };
}

// ---------------------------------------------------------------------------
// CCE-F1: macro-enabled PowerPoint show (.ppsm) + explicit Visio/Access boundary
// ---------------------------------------------------------------------------

test('CCE-F1: .ppsm joins the guarded macro-enabled Office registry with the full macro format matrix', () => {
  assert.ok(EXECUTABLE_EXTENSIONS.has('.ppsm'), '.ppsm must be in the executable/macro registry');
  const macroFormats = ['.docm', '.dotm', '.xlsm', '.xltm', '.xlam', '.pptm', '.potm', '.ppam', '.sldm', '.ppsm', '.xlsb'];
  for (const ext of macroFormats) {
    assert.ok(EXECUTABLE_EXTENSIONS.has(ext), `${ext} must stay guarded`);
    for (const spelling of [ext, ext.toUpperCase()]) {
      assert.equal(isExecutablePath(`C:\\docs\\sample${spelling}`), true, `lower/upper ${spelling}`);
      assert.equal(isExecutablePath(`C:/docs/sample${spelling}`), true, `slash ${spelling}`);
      assert.equal(isExecutablePath(`C:\\docs\\sample${spelling}.`), true, `trailing dot ${spelling}`);
      assert.equal(isExecutablePath(`C:\\docs\\sample${spelling} `), true, `trailing space ${spelling}`);
      assert.equal(isExecutablePath(`C:\\docs\\sample${spelling}\\`), true, `trailing separator ${spelling}`);
    }
  }
  // Macro-free OOXML and legacy binary formats stay deliberately excluded.
  for (const ext of ['.docx', '.xlsx', '.pptx', '.pps', '.ppsx', '.doc', '.dot', '.xls', '.xlt', '.ppt', '.pot', '.xla', '.ppa']) {
    assert.equal(isExecutablePath(`C:\\docs\\sample${ext}`), false, `${ext} must stay unguarded by explicit decision`);
  }
  // Explicit boundary: Visio macro formats (.vsdm/.vssm/.vstm) and Access
  // databases (.accdb/.accde) are NOT silently claimed as covered.
  for (const ext of ['.vsdm', '.vssm', '.vstm', '.accdb', '.accde']) {
    assert.equal(EXECUTABLE_EXTENSIONS.has(ext), false, `${ext} is explicitly outside the current registry`);
    assert.equal(isExecutablePath(`C:\\docs\\sample${ext}`), false, `${ext} is not guarded until explicitly adopted`);
  }
});

test('CCE-F1 docs: OVERVIEW and REQUIREMENTS document .ppsm and the explicit Visio/Access boundary', () => {
  const overview = readFileSync(join(repoRoot, 'OVERVIEW.md'), 'utf8');
  const requirements = readFileSync(join(repoRoot, 'REQUIREMENTS.md'), 'utf8');
  const lines = overview.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('需要确认的类型是一份保守清单'));
  const end = lines.findIndex((line, i) => i > start && line.startsWith('清单只决定是否需要确认'));
  const section = lines.slice(start, end).join('\n');
  assert.ok(section.includes('`.ppsm`'), 'OVERVIEW macro group must list .ppsm');
  for (const doc of [overview, requirements]) {
    for (const marker of ['.ppsm', '.vsdm', '.vssm', '.vstm', '.accdb', '.accde']) {
      assert.ok(doc.includes(marker), `docs must name ${marker}`);
    }
    assert.match(doc, /Visio/);
    assert.match(doc, /Access/);
  }
});

// ---------------------------------------------------------------------------
// CCE-F2: confirmation and unconfirmed RPC error always show the literal opened
// path, plus the real target when normalized paths differ.
// ---------------------------------------------------------------------------

const f2ClientCases = [
  {
    name: '.DOC 短别名 → .docm 真实长文件',
    literal: 'C:\\work\\MACRO-~1.DOC',
    real: 'C:\\work\\macro-enabled-document.docm',
  },
  {
    name: '.EXE 短别名 → .execonfig 真实长文件',
    literal: 'C:\\work\\QUARTE~1.EXE',
    real: 'C:\\work\\quarterly-report.execonfig',
  },
  {
    name: '.exe 符号链接字面名 → 无害长名真实目标',
    literal: 'C:\\work\\report.exe',
    real: 'C:\\work\\really-a-benign-notes.txt',
  },
];

async function checkF2ClientCase(item) {
  const h = clickHarness({
    resolve: () => ({ exists: true, path: item.literal, directory: 'C:\\work', kind: 'file', executable: true, realPath: item.real }),
  });
  h.click(item.literal);
  await flush();
  assert.equal(h.asks.length, 1);
  assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${item.literal}\n（实际文件：${item.real}）`);
  assert.deepEqual(h.opens, [item.literal], 'the confirmed open still sends the literal path');
  assert.deepEqual(h.confirmations, [true]);
  h.cleanup();
}

test('CCE-F2 client .DOC 8.3 alias to .docm: literal path first and the real file too', () => checkF2ClientCase(f2ClientCases[0]));
test('CCE-F2 client .EXE 8.3 alias to .execonfig: literal path first and the real file too', () => checkF2ClientCase(f2ClientCases[1]));
test('CCE-F2 client .exe symlink to benign note: literal path first and the real file too', () => checkF2ClientCase(f2ClientCases[2]));

test('CCE-F2 client: an ordinary .exe whose real path normalizes to the literal shows only the literal path', async () => {
  const h = clickHarness({
    resolve: () => ({ exists: true, path: 'C:\\work\\setup.exe', directory: 'C:\\work', kind: 'file', executable: true, realPath: 'C:\\work\\setup.exe' }),
  });
  h.click('C:/work/setup.exe');
  await flush();
  assert.equal(h.asks.length, 1);
  assert.equal(h.asks[0], `${CONFIRM_TITLE}\nC:\\work\\setup.exe`);
  assert.ok(!h.asks[0].includes('实际文件'), 'no redundant real-file line for the same normalized path');
  h.cleanup();
});

test('CCE-F2 client: paths that differ only by Windows case/separator normalization count as the same target', async () => {
  for (const [literal, real] of [
    ['C:\\work\\SETUP.EXE', 'C:\\work\\setup.exe'],
    ['C:/work/sub/../setup.exe', 'C:\\work\\setup.exe'],
    ['C:\\work\\setup.exe\\', 'C:\\work\\setup.exe'],
  ]) {
    const h = clickHarness({
      resolve: () => ({ exists: true, path: literal, directory: 'C:\\work', kind: 'file', executable: true, realPath: real }),
    });
    h.click('C:/work/setup.exe');
    await flush();
    assert.equal(h.asks.length, 1);
    assert.ok(h.asks[0].includes(literal), `literal path shown verbatim: ${h.asks[0]}`);
    assert.ok(!h.asks[0].includes('实际文件'), `same normalized target must not repeat real path: ${h.asks[0]}`);
    h.cleanup();
  }
});

test('CCE-F2 client: realPath null/absent (older host) still names the literal opened path', async () => {
  for (const resolved of [
    { exists: true, path: 'C:\\work\\legacy.exe', directory: 'C:\\work', kind: 'file', executable: true, realPath: null },
    { exists: true, path: 'C:\\work\\legacy.exe', directory: 'C:\\work', kind: 'file', executable: true },
  ]) {
    const h = clickHarness({ resolve: () => resolved });
    h.click('C:/work/legacy.exe');
    await flush();
    assert.equal(h.asks.length, 1);
    assert.equal(h.asks[0], `${CONFIRM_TITLE}\nC:\\work\\legacy.exe`);
    h.cleanup();
  }
});

const f2RealShortFixtures = [
  { name: 'CCE-F2 real NTFS: .DOC 8.3 short alias of macro-enabled-document.docm', longName: 'macro-enabled-document.docm', literalExt: '.DOC', realBase: 'macro-enabled-document.docm' },
  { name: 'CCE-F2 real NTFS: .EXE 8.3 short alias of quarterly-report.execonfig', longName: 'quarterly-report.execonfig', literalExt: '.EXE', realBase: 'quarterly-report.execonfig' },
];

async function checkF2RealShortAlias(item) {
  await withTempDir(async (dir) => {
      const longPath = join(dir, item.longName);
      writeFileSync(longPath, 'synthetic non-executable-content fixture');
      const longReal = realpathSync.native(longPath);
      const shortPath = shortPathOf(longReal);
      const shortBase = basename(shortPath);
      assert.match(shortBase, /~\d/, `real 8.3 alias expected, got ${shortBase}`);
      assert.equal(win32.extname(shortBase).toUpperCase(), item.literalExt);

      const probed = await probeLocalPath({ path: shortPath });
      assert.equal(probed.exists, true);
      assert.equal(probed.kind, 'file');
      assert.equal(probed.path, win32.normalize(shortPath), 'opened/returned path stays literal');
      assert.equal(probed.executable, true);
      assert.ok(probed.realPath);
      assert.equal(basename(probed.realPath).toLowerCase(), item.realBase);
      assert.notEqual(probed.realPath.toLowerCase(), probed.path.toLowerCase(), 'fixture must make literal and real differ');

      const launched = [];
      const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
      await assert.rejects(openLocalPathWithDeps({ path: shortPath }, deps), (error) => {
        assert.ok(error.message.startsWith('打开可执行文件需要先在界面中确认：'), error.message);
        assert.ok(error.message.includes(probed.path), `RPC refusal must name the literal opened path: ${error.message}`);
        assert.ok(error.message.includes(`（实际文件：${probed.realPath}）`), `RPC refusal must name the real target: ${error.message}`);
        return true;
      });
      assert.deepEqual(launched, [], 'unconfirmed alias never launches');
      const opened = await openLocalPathWithDeps({ path: shortPath, confirmed: true }, deps);
      assert.deepEqual(opened, { path: probed.path, kind: 'file' });
      assert.deepEqual(launched, [`file:${probed.path}`], 'confirmed launch hands the literal alias to Explorer');

      // The same probe result also drives the client confirmation text.
      const h = clickHarness({ resolve: () => probed });
      h.click(shortPath);
      await flush();
      assert.equal(h.asks.length, 1);
      assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${probed.path}\n（实际文件：${probed.realPath}）`);
      assert.deepEqual(h.opens, [probed.path]);
      assert.deepEqual(h.confirmations, [true]);
      h.cleanup();
  });
}

test('CCE-F2 real NTFS .DOC short alias of a macro-enabled document: probe, RPC refusal and confirmation show literal+actual, confirmed launch stays literal', { skip: WINDOWS_ONLY }, () => checkF2RealShortAlias(f2RealShortFixtures[0]));
test('CCE-F2 real NTFS .EXE short alias of an execonfig file: probe, RPC refusal and confirmation show literal+actual, confirmed launch stays literal', { skip: WINDOWS_ONLY }, () => checkF2RealShortAlias(f2RealShortFixtures[1]));

test('CCE-F2 real symlink: report.exe → really-a-benign-notes.txt is shown transparently in the confirmation and RPC refusal, and still opens literally after consent', { skip: WINDOWS_ONLY }, async (t) => {
  await withTempDir(async (dir) => {
    const target = join(dir, 'really-a-benign-notes.txt');
    const link = join(dir, 'report.exe');
    writeFileSync(target, 'synthetic harmless notes');
    try {
      symlinkSync(target, link, 'file');
    } catch (error) {
      if (error?.code === 'EPERM' || error?.code === 'EACCES') {
        t.skip(`file symlink creation requires SeCreateSymbolicLinkPrivilege/Developer Mode: ${error.code}`);
        return;
      }
      throw error;
    }
    const realTarget = realpathSync.native(target);
    const probed = await probeLocalPath({ path: link });
    assert.equal(probed.exists, true);
    assert.equal(probed.kind, 'file');
    assert.equal(probed.path, win32.normalize(link));
    assert.equal(probed.executable, true);
    assert.ok(probed.realPath);
    assert.equal(probed.realPath.toLowerCase(), realTarget.toLowerCase());
    assert.notEqual(probed.realPath.toLowerCase(), probed.path.toLowerCase());

    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
    await assert.rejects(openLocalPathWithDeps({ path: link }, deps), (error) => {
      assert.ok(error.message.includes(probed.path), `literal report.exe must be named: ${error.message}`);
      assert.ok(error.message.includes(`（实际文件：${probed.realPath}）`), `actual notes target must be named: ${error.message}`);
      return true;
    });
    assert.deepEqual(launched, []);
    const opened = await openLocalPathWithDeps({ path: link, confirmed: true }, deps);
    assert.deepEqual(opened, { path: probed.path, kind: 'file' });
    assert.deepEqual(launched, [`file:${probed.path}`]);

    const h = clickHarness({ resolve: () => probed });
    h.click(link);
    await flush();
    assert.equal(h.asks.length, 1);
    assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${probed.path}\n（实际文件：${probed.realPath}）`);
    h.cleanup();
  });
});

test('CCE-F2 real NTFS: ordinary setup.exe shows only the literal path in both the confirmation and RPC refusal', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    writeFileSync(exe, 'synthetic executable placeholder, never launched by the test');
    const probed = await probeLocalPath({ path: exe });
    assert.equal(probed.exists, true);
    assert.equal(probed.kind, 'file');
    assert.equal(probed.executable, true);
    assert.ok(probed.realPath);
    assert.equal(probed.realPath.toLowerCase(), probed.path.toLowerCase(), 'canonical temp dir keeps literal == real for the ordinary case');
    assert.equal(probed.executable, true);
    assert.ok(!probed.realPath.includes('~'));

    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
    await assert.rejects(openLocalPathWithDeps({ path: exe }, deps), (error) => {
      assert.equal(error.message, `打开可执行文件需要先在界面中确认：${probed.path}`);
      assert.ok(!error.message.includes('实际文件'));
      return true;
    });
    assert.deepEqual(launched, []);
    const opened = await openLocalPathWithDeps({ path: exe, confirmed: true }, deps);
    assert.deepEqual(opened, { path: probed.path, kind: 'file' });
    assert.deepEqual(launched, [`file:${probed.path}`]);

    const h = clickHarness({ resolve: () => probed });
    h.click(exe);
    await flush();
    assert.equal(h.asks.length, 1);
    assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${probed.path}`);
    assert.ok(!h.asks[0].includes('实际文件'));
    assert.deepEqual(h.opens, [probed.path]);
    assert.deepEqual(h.confirmations, [true]);
    h.cleanup();
  });
});

// ---------------------------------------------------------------------------
// CCE-F3: sanitizeUiError custom cap + budget reservation so title and origin
// (mapped before/after paths + guidance) can never be squeezed out by reason.
// ---------------------------------------------------------------------------

const ORIGIN_PREFIX = '\n\n链接中的 Linux 路径 ';
const ORIGIN_MID = ' 按“Linux 路径映射”设置换算为 ';
const ORIGIN_SUFFIX = '；如果本机位置不同，请在设置中调整映射。';
const originFor = (linuxPath, mappedPath) => `${ORIGIN_PREFIX}${linuxPath}${ORIGIN_MID}${mappedPath}${ORIGIN_SUFFIX}`;
const short = 'neutral failure detail';

test('CCE-F3 sanitizeUiError: custom maxLength caps after redaction (default stays 1000)', () => {
  assert.equal(MAX_UI_ERROR_CHARS, 1000);
  assert.equal(MAX_UI_MESSAGE_CHARS, 1000);
  const huge = 'diagnostic '.repeat(5000);
  for (const limit of [240, 300, 500, 988]) {
    const out = sanitizeUiError(huge, limit);
    assert.ok(out.length <= limit, `limit ${limit}: got ${out.length}`);
    assert.ok(out.endsWith(MARKER), `limit ${limit}: marker counted inside budget`);
    assert.ok(out.startsWith('diagnostic diagnostic'));
  }
  // The email sits just before the custom cap: redaction runs BEFORE truncation.
  const boundary = `${'word '.repeat(40)}alice@example.com ${'tail '.repeat(100)}`;
  const sealed = sanitizeUiError(boundary, 240);
  assert.ok(sealed.length <= 240);
  assert.ok(sealed.includes('[邮箱已隐藏]'));
  for (const token of ['alice', 'example', '@example', 'alice@']) {
    assert.ok(!sealed.toLowerCase().includes(token), `no email fragment ${token}: ${sealed}`);
  }
  assert.equal(sanitizeUiError(sealed, 240), sealed, 'custom-capped funnel is idempotent');
  assert.equal(sanitizeUiError(short, 240), short);
  assert.equal(sanitizeUiError(huge).length, 1000, 'omitted limit keeps historical default');
  assert.equal(sanitizeUiError(huge, 0), '');
  assert.equal(sanitizeUiError(huge, -5), '');
});

test('CCE-F3 installClickExplorer: a very long external reason is sanitized within its own budget and the complete origin survives; total <= 1000', async () => {
  const reason = `启动失败：contact leaked.person@example.invalid PGPASSWORD=syntheticPGPASS789 backup 'D:\\CorpSecrets\\annual report.txt' failed ` + 'verbosity '.repeat(180) + 'end-of-reason';
  assert.ok(reason.length > 1500);
  const mappings = [{ linux: '/e/', windows: 'E:\\' }];
  const h = clickHarness({ mappings, openError: new Error(reason), resolve: (path) => ({ exists: true, path, directory: 'E:\\work', kind: 'file' }) });
  h.click('/e/work/a.md');
  await flush();
  assert.equal(h.errors.length, 1);
  const message = h.errors[0];
  const origin = originFor('/e/work/a.md', 'E:\\work\\a.md');
  assert.ok(message.startsWith('无法用系统默认程序打开\n'), message.slice(0, 60));
  assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `total must stay <=1000, got ${message.length}`);
  assert.ok(message.includes(origin), `origin must be complete and raw: ${message.slice(-160)}`);
  assert.ok(message.includes('启动失败'), 'external reason prefix kept');
  assert.ok(message.includes('[邮箱已隐藏]'), 'email redacted before truncation');
  assert.ok(message.includes('[REDACTED]'), 'credential redacted before truncation');
  assert.ok(message.includes('[路径已隐藏]'), 'other absolute path redacted');
  assert.ok(message.includes(MARKER), 'oversized reason carries the truncation marker');
  for (const secret of ['leaked.person@example.invalid', 'syntheticPGPASS789', 'CorpSecrets', 'annual report.txt', 'end-of-reason']) {
    assert.ok(!message.includes(secret), `must not leak/retain past reason budget: ${secret}`);
  }
  h.cleanup();
});

test('CCE-F3 installClickExplorer: extreme mapped paths are bounded separately with key path head/tail + guidance kept and reason still has budget', async () => {
  const longRel = 'deep-segment/'.repeat(90) + 'report.md';
  const href = `/e/${longRel}`;
  const mapped = `E:\\${longRel.replaceAll('/', '\\')}`;
  assert.ok(originFor(href, mapped).length > 2400);
  const reason = '启动失败：contact leaked.person@example.invalid PGPASSWORD=syntheticPGPASS789 ' + 'verbosity '.repeat(180) + 'end-of-reason';
  const h = clickHarness({
    mappings: [{ linux: '/e/', windows: 'E:\\' }],
    openError: new Error(reason),
    resolve: (path) => ({ exists: true, path, directory: 'E:\\', kind: 'file' }),
  });
  h.click(href);
  await flush();
  assert.equal(h.errors.length, 1);
  const message = h.errors[0];
  assert.ok(message.startsWith('无法用系统默认程序打开\n'));
  assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `extreme paths total <=1000, got ${message.length}`);
  // Both key paths survive with their identifying head and file-name tail.
  assert.ok(message.includes('链接中的 Linux 路径 /e/deep-segment/'), 'Linux path head kept');
  assert.ok(message.includes('换算为 E:\\deep-segment\\'), 'mapped Windows path head kept');
  assert.ok(message.includes(ORIGIN_SUFFIX), 'mapping adjustment guidance kept');
  assert.ok(message.includes('report.md'), 'file-name tail kept');
  assert.ok(message.includes(MARKER), 'origin paths/reason are visibly truncated with marker');
  assert.ok(message.includes('启动失败'), 'long reason still gets the remaining budget');
  assert.ok(message.includes('[邮箱已隐藏]') && message.includes('[REDACTED]'), 'reason still redacted first');
  for (const secret of ['leaked.person@example.invalid', 'syntheticPGPASS789', 'end-of-reason']) {
    assert.ok(!message.includes(secret), `external reason secret must not leak: ${secret}`);
  }
  h.cleanup();
});

test('CCE-F3 Ctrl+click missing target: an extreme mapped path keeps title, both paths head/tail, guidance and stays bounded', async () => {
  const longRel = 'deep-segment/'.repeat(90) + 'missing.md';
  const href = `/e/${longRel}`;
  const mapped = `E:\\${longRel.replaceAll('/', '\\')}`;
  const h = clickHarness({
    mappings: [{ linux: '/e/', windows: 'E:\\' }],
    resolve: () => ({ exists: false, path: mapped, code: 'ENOENT' }),
  });
  h.click(href, { ctrlKey: true });
  await flush();
  assert.equal(h.errors.length, 1);
  const message = h.errors[0];
  assert.ok(message.startsWith('无法在文件管理器中定位\n'));
  assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `Ctrl prompt <=1000, got ${message.length}`);
  assert.ok(message.includes('ENOENT'));
  assert.ok(message.includes('链接中的 Linux 路径 /e/deep-segment/'), 'Linux path kept in origin');
  assert.ok(message.includes('换算为 E:\\deep-segment\\'), 'mapped path kept in origin');
  assert.ok(message.includes(ORIGIN_SUFFIX), 'guidance survives extreme path');
  assert.ok(message.includes('missing.md'), 'tail filename survives');
  assert.ok(message.includes(MARKER), 'bounded with marker');
  h.cleanup();
});

// ---------------------------------------------------------------------------
// CCE-F4: trailing separators/whitespace cannot hide an executable basename
// ---------------------------------------------------------------------------

test('CCE-F4 shared isExecutablePath: trailing separators and whitespace are stripped before reading the basename', () => {
  for (const path of [
    'C:\\work\\setup.exe\\',
    'C:/work/setup.exe/',
    'C:\\work\\setup.exe \\',
    'C:\\work\\setup.exe.\\',
    'C:\\work\\SETUP.EXE///',
    'C:\\work\\setup.exe   ',
    'C:\\work\\macro-enabled-document.docm\\',
    'C:/work/show.ppsm/',
    'C:\\work\\script.bat \\ ',
  ]) {
    assert.equal(isExecutablePath(path), true, `must still be guarded: ${JSON.stringify(path)}`);
  }
  for (const path of ['C:\\work\\report.txt\\', 'C:/work/notes.md/', 'C:\\work\\folder.exe-not\\', 'C:\\work\\plain.txt   ', 'C:\\work\\docs.docx\\']) {
    assert.equal(isExecutablePath(path), false, `ordinary text/document stays unguarded: ${JSON.stringify(path)}`);
  }
});

test('CCE-F4 real NTFS: injected realpath EACCES still marks trailing-separator setup.exe and macro document names executable and unconfirmed opens launch nothing', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    const macro = join(dir, 'macro-enabled-document.docm');
    const shortLike = join(dir, 'MACRO~1.DOC');
    writeFileSync(exe, 'synthetic executable placeholder');
    writeFileSync(macro, 'synthetic macro document placeholder');
    writeFileSync(shortLike, 'synthetic short-name-like placeholder');
    const failingRealpath = async () => { throw Object.assign(new Error('realpath unavailable'), { code: 'EACCES' }); };
    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); }, realpathNative: failingRealpath };
    for (const [file, label] of [[exe, 'setup.exe'], [macro, 'macro-enabled-document.docm'], [shortLike, 'MACRO~1.DOC']]) {
      for (const spelling of [`${file}\\`, `${file}/`]) {
        const probed = await probeLocalPath({ path: spelling }, { realpathNative: failingRealpath });
        assert.equal(probed.exists, true, `${label} trailing separator must stat the file: ${spelling}`);
        assert.equal(probed.kind, 'file', label);
        assert.equal(probed.realPath, null, label);
        assert.equal(probed.executable, true, `${label} must require confirmation when realpath fails: ${spelling}`);
        await assert.rejects(openLocalPathWithDeps({ path: spelling }, deps), /需要先在界面中确认/, `${label} unconfirmed must be refused`);
        assert.deepEqual(launched, [], `${label} unconfirmed never launches`);
      }
    }
    // Control: a normal non-executable file with a trailing separator is not over-confirmed.
    const normal = join(dir, 'report.txt');
    writeFileSync(normal, 'synthetic notes');
    const normalProbe = await probeLocalPath({ path: `${normal}\\` }, { realpathNative: failingRealpath });
    assert.equal(normalProbe.exists, true);
    assert.equal(normalProbe.executable, false);
    const opened = await openLocalPathWithDeps({ path: `${normal}\\` }, deps);
    assert.equal(opened.kind, 'file');
    assert.equal(launched.length, 1);
    assert.ok(launched[0].startsWith(`file:${normal}`), launched[0]);
  });
});

// ---------------------------------------------------------------------------
// CCE-F5: a directory whose name merely ends in an executable extension is not
// an executable open and must not raise the anti-misclick confirmation.
// ---------------------------------------------------------------------------

test('CCE-F5 client: directory named release.exe / build.cmd opens without the executable confirmation', async () => {
  for (const dirName of ['release.exe', 'build.cmd', 'macro.DOCM']) {
    const dirPath = `C:\\work\\${dirName}`;
    const h = clickHarness({
      resolve: () => ({ exists: true, path: dirPath, directory: 'C:\\work', kind: 'directory', executable: false, realPath: null }),
    });
    h.click(`C:/work/${dirName}`);
    await flush();
    assert.deepEqual(h.asks, [], `${dirName}: directory must not raise an executable confirmation`);
    assert.deepEqual(h.opens, [dirPath], `${dirName}: the folder is still handed to the default directory open path`);
    assert.deepEqual(h.confirmations, [false], `${dirName}: confirmed flag stays false for a directory`);
    h.cleanup();
  }
});

test('CCE-F5 client: a real FILE named release.exe still asks; kind=file is the deciding boundary', async () => {
  const h = clickHarness({
    resolve: () => ({ exists: true, path: 'C:\\work\\release.exe', directory: 'C:\\work', kind: 'file', executable: true, realPath: null }),
  });
  h.click('C:/work/release.exe');
  await flush();
  assert.equal(h.asks.length, 1);
  assert.deepEqual(h.confirmations, [true]);
  assert.deepEqual(h.opens, ['C:\\work\\release.exe']);
  h.cleanup();
});
