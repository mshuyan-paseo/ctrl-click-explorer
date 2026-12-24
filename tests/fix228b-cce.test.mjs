/**
 * 228-B behaviour regressions kept under the stateless confirmed-target design:
 * macro formats (.ppsm/.vsdm/Access) confirm; confirmation shows literal + actual
 * target transparently; long external reasons keep mapped origin bounded; trailing
 * separators never bypass confirmation; directories named like executables never ask.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, win32 } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { installClickExplorer } from '../client/gesture.ts';
import { captureTarget } from '../server/local-path.ts';
import { openLocalPathWithDeps } from '../server/open-path.ts';
import { classifyTarget, DIRECT_TYPES } from '../server/target-policy.ts';
import { OPEN_NEEDS_CONFIRM } from '../shared/target-display.ts';
import { MAX_UI_ERROR_CHARS, MAX_UI_MESSAGE_CHARS, sanitizeUiError } from '../shared/ui-error.ts';
import { overviewPolicySection } from './target-policy-doc-section.mjs';

const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：本地路径解析与确认协议仅在 Windows 启用';
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIRM_TITLE = '将用系统默认程序打开此文件：';
const WARNING = '该类型可能会执行代码';
const MARKER = '…[truncated]';

function shortPathOf(realLongPath) {
  const escaped = realLongPath.replace(/'/g, "''");
  const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; (New-Object -ComObject Scripting.FileSystemObject).GetFile('${escaped}').ShortPath`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true }).trim();
}

async function withTempDir(run) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'paseo-cce-228b-')));
  try { return await run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};

function clickHarness(options = {}) {
  let handler;
  const opens = [];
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
    openPath: async (path, confirmedTarget) => {
      opens.push({ path, confirmedTarget });
      if (options.openError) throw options.openError;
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
  return { opens, asks, errors, click, cleanup };
}

// ---------------------------------------------------------------------------
// CCE-F1: macro-enabled Office formats confirm under the known-safe direct policy
// ---------------------------------------------------------------------------

test('CCE-F1: .ppsm, legacy binary .pps and the full macro-enabled Office matrix require confirmation; none are in the direct table', () => {
  const macroFormats = ['.docm', '.dotm', '.xlsm', '.xltm', '.xlam', '.pptm', '.potm', '.ppam', '.sldm', '.ppsm', '.xlsb'];
  for (const ext of macroFormats) {
    assert.equal(DIRECT_TYPES.has(ext), false, `${ext} must not be direct`);
    const path = `C:\\docs\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'confirm', reason: 'not-known-inert' }, ext);
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path.toUpperCase(), realPath: path.toUpperCase() }), { decision: 'confirm', reason: 'not-known-inert' }, `${ext} upper`);
  }
  for (const ext of ['.pps']) {
    for (const spelling of [ext, ext.toUpperCase()]) {
      const path = `C:\\docs\\sample${spelling}`;
      assert.equal(DIRECT_TYPES.has(ext), false, '.pps is legacy binary PowerPoint 97-2003 slideshow (may carry VBA), not known-safe OOXML');
      assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'confirm', reason: 'not-known-inert' }, `${spelling} must confirm`);
      assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: `C:\\docs\\sample${ext}` }), { decision: 'confirm', reason: 'not-known-inert' }, `${spelling} literal with canonical .pps must confirm`);
    }
  }
  for (const ext of ['.docx', '.xlsx', '.pptx', '.ppsx']) {
    const path = `C:\\docs\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'known-inert' }, ext);
  }
  for (const ext of ['.doc', '.dot', '.xls', '.xlt', '.ppt', '.pot', '.xla', '.ppa']) {
    const path = `C:\\docs\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'legacy-office-exempt' }, ext);
  }
  for (const ext of ['.vsdm', '.vssm', '.vstm', '.accdb', '.accde']) {
    assert.equal(DIRECT_TYPES.has(ext), false, `${ext} is not known safe`);
    const path = `C:\\docs\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'confirm', reason: 'not-known-inert' }, ext);
  }
});

test('CCE-F1 docs: OVERVIEW and REQUIREMENTS describe macro formats, direct types, The legacy exemption and Visio/Access confirmation', () => {
  const overview = readFileSync(join(repoRoot, 'OVERVIEW.md'), 'utf8');
  const requirements = readFileSync(join(repoRoot, 'REQUIREMENTS.md'), 'utf8');
  const section = overviewPolicySection(overview);
  assert.ok(section.includes('已知安全类型直开') || section.includes('已知安全'), 'OVERVIEW must explain the known-safe direct policy');
  assert.ok(section.includes('`.ppsm`'), 'OVERVIEW must mention .ppsm as macro-enabled and confirmed');
  assert.ok(section.includes('`.pps`'), 'OVERVIEW must name legacy binary .pps');
  assert.ok(!section.includes('## Unreleased'), 'policy section must exclude changelog history');
  const confirmBlock = section.slice(section.indexOf('以下情况一律先确认'));
  assert.ok(confirmBlock.includes('`.pps`') && /\.pps.*(?:二进制|旧式)/.test(confirmBlock), '.pps belongs to the confirmation paragraph as legacy binary');
  for (const doc of [overview, requirements]) {
    for (const marker of ['.ppsm', '.vsdm', '.vssm', '.vstm', '.accdb', '.accde']) {
      assert.ok(doc.includes(marker), `docs must name ${marker}`);
    }
    assert.match(doc, /Visio/);
    assert.match(doc, /Access/);
  }
});

// ---------------------------------------------------------------------------
// CCE-F2: confirmation and refusal name the literal opened path; when the
// canonical target differs, both are shown. confirmedTarget is the actual target.
// ---------------------------------------------------------------------------

const f2ClientCases = [
  { name: '.DOC 短别名 → .docm 真实长文件', literal: 'C:\\work\\MACRO-~1.DOC', real: 'C:\\work\\macro-enabled-document.docm' },
  { name: '.EXE 短别名 → .execonfig 真实长文件', literal: 'C:\\work\\QUARTE~1.EXE', real: 'C:\\work\\quarterly-report.execonfig' },
  { name: '.exe 符号链接字面名 → 无害长名真实目标', literal: 'C:\\work\\report.exe', real: 'C:\\work\\really-a-benign-notes.txt' },
];

async function checkF2ClientCase(item) {
  const h = clickHarness({
    resolve: () => ({
      exists: true, path: item.literal, directory: 'C:\\work', kind: 'file', realPath: item.real,
      decision: 'confirm', reason: 'not-known-inert',
    }),
  });
  h.click(item.literal);
  await flush();
  assert.equal(h.asks.length, 1);
  assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${item.literal}\n（实际文件：${item.real}）\n${WARNING}`);
  assert.deepEqual(h.opens, [{ path: item.literal, confirmedTarget: item.real }], '打开字面路径，确认见证为展示的实际目标');
  h.cleanup();
}

test('CCE-F2 client .DOC 8.3 alias to .docm: literal path first and the real file too', () => checkF2ClientCase(f2ClientCases[0]));
test('CCE-F2 client .EXE 8.3 alias to .execonfig: literal path first and the real file too', () => checkF2ClientCase(f2ClientCases[1]));
test('CCE-F2 client .exe symlink to benign note: literal path first and the real file too', () => checkF2ClientCase(f2ClientCases[2]));

test('CCE-F2 client: an ordinary .exe whose real path normalizes to the literal shows only the literal path', async () => {
  const h = clickHarness({
    resolve: () => ({
      exists: true, path: 'C:\\work\\setup.exe', directory: 'C:\\work', kind: 'file', realPath: 'C:\\work\\setup.exe',
      decision: 'confirm', reason: 'not-known-inert',
    }),
  });
  h.click('C:/work/setup.exe');
  await flush();
  assert.equal(h.asks.length, 1);
  assert.equal(h.asks[0], `${CONFIRM_TITLE}\nC:\\work\\setup.exe\n${WARNING}`);
  assert.ok(!h.asks[0].includes('实际文件'), 'no redundant real-file line for the same normalized path');
  assert.deepEqual(h.opens, [{ path: 'C:\\work\\setup.exe', confirmedTarget: 'C:\\work\\setup.exe' }]);
  h.cleanup();
});

test('CCE-F2 client: paths that differ only by Windows case/separator normalization count as the same display target', async () => {
  for (const [literal, real] of [
    ['C:\\work\\SETUP.EXE', 'C:\\work\\setup.exe'],
    ['C:/work/sub/../setup.exe', 'C:\\work\\setup.exe'],
    ['C:\\work\\setup.exe\\', 'C:\\work\\setup.exe'],
  ]) {
    const h = clickHarness({
      resolve: () => ({
        exists: true, path: literal, directory: 'C:\\work', kind: 'file', realPath: real,
        decision: 'confirm', reason: 'not-known-inert',
      }),
    });
    h.click('C:/work/setup.exe');
    await flush();
    assert.equal(h.asks.length, 1);
    assert.ok(h.asks[0].includes(literal), `literal path shown verbatim: ${h.asks[0]}`);
    assert.ok(!h.asks[0].includes('实际文件'), `same normalized target must not repeat real path: ${h.asks[0]}`);
    assert.deepEqual(h.opens, [{ path: literal, confirmedTarget: real }], 'confirmedTarget is realPath when present');
    h.cleanup();
  }
});

test('CCE-F2 client: realPath null still names the literal path and sends it as confirmedTarget; incomplete old-host data fails closed', async () => {
  const valid = clickHarness({
    resolve: () => ({
      exists: true, path: 'C:\\work\\legacy.exe', directory: 'C:\\work', kind: 'file', realPath: null,
      decision: 'confirm', reason: 'canonical-unresolved',
    }),
  });
  valid.click('C:/work/legacy.exe');
  await flush();
  assert.equal(valid.asks.length, 1);
  assert.equal(valid.asks[0], `${CONFIRM_TITLE}\nC:\\work\\legacy.exe\n${WARNING}`);
  assert.deepEqual(valid.opens, [{ path: 'C:\\work\\legacy.exe', confirmedTarget: 'C:\\work\\legacy.exe' }]);
  valid.cleanup();

  const incomplete = clickHarness({
    resolve: () => ({ exists: true, path: 'C:\\work\\legacy.exe', directory: 'C:\\work', kind: 'file', executable: true, realPath: null }),
  });
  incomplete.click('C:/work/legacy.exe');
  await flush();
  assert.deepEqual(incomplete.asks, []);
  assert.deepEqual(incomplete.opens, []);
  assert.equal(incomplete.errors.length, 1);
  assert.match(incomplete.errors[0], /信息不完整/);
  incomplete.cleanup();
});

const f2RealShortFixtures = [
  { longName: 'macro-enabled-document.docm', literalExt: '.DOC', realBase: 'macro-enabled-document.docm' },
  { longName: 'quarterly-report.execonfig', literalExt: '.EXE', realBase: 'quarterly-report.execonfig' },
];

async function checkF2RealShortAlias(item) {
  await withTempDir(async (dir) => {
    const longPath = join(dir, item.longName);
    writeFileSync(longPath, 'synthetic non-executable-content fixture');
    const longReal = realpathSync.native(longPath);
    const shortPath = shortPathOf(longReal);
    const shortBase = basename(shortPath);
    assert.match(shortBase, /~\d/);
    assert.equal(win32.extname(shortBase).toUpperCase(), item.literalExt);
    const snap = await captureTarget({ path: shortPath });
    assert.equal(snap.exists, true);
    assert.equal(snap.kind, 'file');
    assert.equal(snap.path, win32.normalize(shortPath), 'opened/returned path stays literal');
    assert.equal(snap.decision, 'confirm');
    assert.ok(snap.realPath);
    assert.equal(basename(snap.realPath).toLowerCase(), item.realBase);
    assert.notEqual(snap.realPath.toLowerCase(), snap.path.toLowerCase(), 'fixture must make literal and real differ');

    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
    await assert.rejects(openLocalPathWithDeps({ path: shortPath }, deps), (error) => {
      assert.ok(error.message.startsWith(`${OPEN_NEEDS_CONFIRM}：\n`), `unconfirmed alias refusal carries the shared confirm prefix: ${error.message}`);
      assert.ok(error.message.includes(snap.path), `unconfirmed alias refusal names the literal opened path: ${error.message}`);
      assert.ok(error.message.includes(`（实际文件：${snap.realPath}）`), `unconfirmed alias refusal discloses the actual file too: ${error.message}`);
      return true;
    });
    assert.deepEqual(launched, [], 'unconfirmed alias never launches');
    const opened = await openLocalPathWithDeps({ path: shortPath, confirmedTarget: snap.realPath }, deps);
    assert.deepEqual(opened, { path: snap.path, kind: 'file' });
    assert.deepEqual(launched, [`file:${snap.path}`], 'confirmed launch hands the literal alias to Explorer');

    const h = clickHarness({ resolve: () => snap });
    h.click(shortPath);
    await flush();
    assert.equal(h.asks.length, 1);
    assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${snap.path}\n（实际文件：${snap.realPath}）\n${WARNING}`);
    assert.deepEqual(h.opens, [{ path: snap.path, confirmedTarget: snap.realPath }]);
    h.cleanup();
  });
}

test('CCE-F2 real NTFS .DOC short alias of a macro-enabled document: both names shown, confirmed launch stays literal', { skip: WINDOWS_ONLY }, () => checkF2RealShortAlias(f2RealShortFixtures[0]));
test('CCE-F2 real NTFS .EXE short alias of an execonfig file: both names shown, confirmed launch stays literal', { skip: WINDOWS_ONLY }, () => checkF2RealShortAlias(f2RealShortFixtures[1]));

test('CCE-F2 real symlink: report.exe → really-a-benign-notes.txt is shown transparently and still opens literally after consent', { skip: WINDOWS_ONLY }, async (t) => {
  await withTempDir(async (dir) => {
    const target = join(dir, 'really-a-benign-notes.txt');
    const link = join(dir, 'report.exe');
    writeFileSync(target, 'synthetic harmless notes');
    try { symlinkSync(target, link, 'file'); } catch (error) {
      if (error?.code === 'EPERM' || error?.code === 'EACCES') { t.skip(`file symlink creation unavailable: ${error.code}`); return; }
      throw error;
    }
    const realTarget = realpathSync.native(target);
    const snap = await captureTarget({ path: link });
    assert.equal(snap.exists, true);
    assert.equal(snap.kind, 'file');
    assert.equal(snap.path, win32.normalize(link));
    assert.equal(snap.decision, 'confirm');
    assert.ok(snap.realPath);
    assert.equal(snap.realPath.toLowerCase(), realTarget.toLowerCase());
    assert.notEqual(snap.realPath.toLowerCase(), snap.path.toLowerCase());

    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
    await assert.rejects(openLocalPathWithDeps({ path: link }, deps), (error) => {
      assert.ok(error.message.startsWith(`${OPEN_NEEDS_CONFIRM}：\n`), `unconfirmed symlink refusal carries the shared confirm prefix: ${error.message}`);
      assert.ok(error.message.includes(snap.path), `unconfirmed symlink refusal names the literal opened path: ${error.message}`);
      assert.ok(error.message.includes(`（实际文件：${snap.realPath}）`), `unconfirmed symlink refusal discloses the actual file too: ${error.message}`);
      return true;
    });
    assert.deepEqual(launched, []);
    const opened = await openLocalPathWithDeps({ path: link, confirmedTarget: snap.realPath }, deps);
    assert.deepEqual(opened, { path: snap.path, kind: 'file' });
    assert.deepEqual(launched, [`file:${snap.path}`]);

    const h = clickHarness({ resolve: () => snap });
    h.click(link);
    await flush();
    assert.equal(h.asks.length, 1);
    assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${snap.path}\n（实际文件：${snap.realPath}）\n${WARNING}`);
    assert.deepEqual(h.opens, [{ path: snap.path, confirmedTarget: snap.realPath }]);
    h.cleanup();
  });
});

test('CCE-F2 real NTFS: ordinary setup.exe shows only the literal path and still launches the literal fresh path', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    writeFileSync(exe, 'synthetic executable placeholder, never launched by the test');
    const snap = await captureTarget({ path: exe });
    assert.equal(snap.exists, true);
    assert.equal(snap.kind, 'file');
    assert.equal(snap.decision, 'confirm');
    assert.ok(snap.realPath);
    assert.equal(snap.realPath.toLowerCase(), snap.path.toLowerCase());
    assert.equal(snap.realPath.includes('~'), false);

    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
    await assert.rejects(openLocalPathWithDeps({ path: exe }, deps), (error) => {
      assert.ok(error.message.startsWith(`${OPEN_NEEDS_CONFIRM}：\n`), `ordinary unconfirmed .exe refusal carries the shared confirm prefix: ${error.message}`);
      assert.ok(error.message.includes(snap.path), `ordinary unconfirmed .exe refusal names the literal opened path: ${error.message}`);
      assert.equal(error.message.includes('实际文件'), false, `ordinary .exe with the same canonical name has no redundant actual-file line: ${error.message}`);
      return true;
    });
    assert.deepEqual(launched, []);
    const opened = await openLocalPathWithDeps({ path: exe, confirmedTarget: snap.realPath }, deps);
    assert.deepEqual(opened, { path: snap.path, kind: 'file' });
    assert.deepEqual(launched, [`file:${snap.path}`]);

    const h = clickHarness({ resolve: () => snap });
    h.click(exe);
    await flush();
    assert.equal(h.asks.length, 1);
    assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${snap.path}\n${WARNING}`);
    assert.equal(h.asks[0].includes('实际文件'), false);
    assert.deepEqual(h.opens, [{ path: snap.path, confirmedTarget: snap.realPath }]);
    h.cleanup();
  });
});

// ---------------------------------------------------------------------------
// CCE-F3: prioritized bounded notices (redaction before truncation, origin reserved).
// ---------------------------------------------------------------------------

const ORIGIN_PREFIX = '\n\n链接中的 Linux 路径 ';
const ORIGIN_MID = ' 按“Linux 路径映射”设置换算为 ';
const ORIGIN_SUFFIX = '；如果本机位置不同，请在设置中调整映射。';
const originFor = (linuxPath, mappedPath) => `${ORIGIN_PREFIX}${linuxPath}${ORIGIN_MID}${mappedPath}${ORIGIN_SUFFIX}`;
const short = 'neutral failure detail';
const directSnapshot = (path, directory = 'E:\\work') => ({
  exists: true, path, directory, kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert',
});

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
  const h = clickHarness({ mappings: [{ linux: '/e/', windows: 'E:\\' }], openError: new Error(reason), resolve: (path) => directSnapshot(path) });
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
    resolve: (path) => directSnapshot(path, 'E:\\'),
  });
  h.click(href);
  await flush();
  assert.equal(h.errors.length, 1);
  const message = h.errors[0];
  assert.ok(message.startsWith('无法用系统默认程序打开\n'));
  assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `extreme paths total <=1000, got ${message.length}`);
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
// CCE-F4/F5 retained under the new protocol.
// ---------------------------------------------------------------------------

test('CCE-F4: trailing separator is cleaned before policy and still requires confirmation when realpath fails', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    writeFileSync(exe, 'synthetic');
    const failing = async () => { throw Object.assign(new Error('realpath denied'), { code: 'EACCES' }); };
    const snap = await captureTarget({ path: `${exe}\\` }, { realpathNative: failing });
    assert.equal(snap.path, win32.normalize(exe));
    assert.equal(snap.realPath, null);
    assert.equal(snap.decision, 'confirm');
    assert.equal(snap.reason, 'canonical-unresolved');
    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); }, realpathNative: failing };
    await assert.rejects(openLocalPathWithDeps({ path: `${exe}\\` }, deps), /打开此文件需要先在界面中确认/);
    assert.deepEqual(launched, []);
    await openLocalPathWithDeps({ path: `${exe}\\`, confirmedTarget: snap.path }, deps);
    assert.deepEqual(launched, [`file:${snap.path}`]);
  });
});

test('CCE-F5 client: directory named release.exe / build.cmd opens without confirmation; a real file still asks', async () => {
  for (const name of ['release.exe', 'build.cmd', 'macro.DOCM']) {
    const dirPath = `C:\\work\\${name}`;
    const h = clickHarness({
      resolve: () => ({ exists: true, path: dirPath, directory: 'C:\\work', kind: 'directory', realPath: null, decision: 'direct', reason: 'directory' }),
    });
    h.click(`C:/work/${name}`);
    await flush();
    assert.deepEqual(h.asks, [], `${name}: directory must not raise an executable confirmation`);
    assert.deepEqual(h.opens, [{ path: dirPath, confirmedTarget: undefined }], `${name}: directory opened with path alone`);
    h.cleanup();
  }
  const filePath = 'C:\\work\\release.exe';
  const h = clickHarness({
    resolve: () => ({ exists: true, path: filePath, directory: 'C:\\work', kind: 'file', realPath: filePath, decision: 'confirm', reason: 'not-known-inert' }),
  });
  h.click('C:/work/release.exe');
  await flush();
  assert.equal(h.asks.length, 1);
  assert.equal(h.asks[0], `${CONFIRM_TITLE}\n${filePath}\n${WARNING}`);
  assert.deepEqual(h.opens, [{ path: filePath, confirmedTarget: filePath }]);
  h.cleanup();
});
