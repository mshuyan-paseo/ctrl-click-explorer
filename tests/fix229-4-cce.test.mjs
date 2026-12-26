/**
 * 可执行文件确认：无状态“确认所见目标”契约。
 * 覆盖唯一分类函数、开发文件直开表、无扩展名规则、真实 NTFS 的短名/符号链接/EACCES、
 * 持续写入中的直开文件、确认后链接改指、确认目标的 Windows 等价写法与旧客户端协议识别。
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { installClickExplorer } from '../client/gesture.ts';
import * as localPathModule from '../server/local-path.ts';
import { openLocalPathWithDeps } from '../server/open-path.ts';
import { openLocalPath } from '../shared/open-path.ts';
import { resolveLocalPath } from '../shared/resolve-path.ts';
import { formatTargetLines, sameWindowsTargetPath } from '../shared/target-display.ts';

const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：本地路径解析与确认协议仅在 Windows 启用';
const TITLE = '将用系统默认程序打开此文件：';
const WARNING = '该类型可能会执行代码';
const REFRESH = '插件已更新，请刷新界面后重试（未打开文件）。';
const CHANGED = '目标已变化，请重新点击';

async function withTempDir(run) {
  // Canonicalize the temp root: on hosts whose TEMP is exposed through an 8.3
  // short name (e.g. ADMINI~1), realpath.native correctly returns the long path,
  // which would otherwise make literal/real comparisons below fail spuriously.
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'paseo-cce-229-4-')));
  try { return await run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function loadPolicy() { return import('../server/target-policy.ts'); }

async function capture(input, deps) {
  assert.equal(typeof localPathModule.captureTarget, 'function', 'server/local-path.ts 必须导出唯一解析入口 captureTarget');
  return localPathModule.captureTarget(typeof input === 'string' ? { path: input } : input, deps);
}

function shortPathOf(longPath) {
  const escaped = longPath.replace(/'/g, "''");
  const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; (New-Object -ComObject Scripting.FileSystemObject).GetFile('${escaped}').ShortPath`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true }).trim();
}

function launcher() {
  const launched = [];
  return { launched, launch: async (path, kind) => { launched.push({ path, kind }); } };
}

const failingRealpath = async () => { throw Object.assign(new Error('realpath denied'), { code: 'EACCES' }); };

test('目标比较：只折叠 ASCII A-Z，K/k 与 Å/å 不等并展示实际文件；分隔符、点段与扩展前缀仍等价', () => {
  // Unicode compatibility characters are distinct NTFS names; full-string toLowerCase() would fold them.
  assert.equal(sameWindowsTargetPath('C:\\work\\k.exe', 'C:\\work\\K.exe'), false, 'Kelvin sign U+212A must not equal ASCII k');
  assert.equal(sameWindowsTargetPath('C:\\work\\K.exe', 'C:\\work\\K.exe'), false, 'ASCII K folds to k only, never to Kelvin sign');
  assert.equal(sameWindowsTargetPath('C:\\work\\å.txt', 'C:\\work\\Å.txt'), false, 'Angstrom sign U+212B must not equal å');
  assert.equal(sameWindowsTargetPath('C:\\work\\å.txt', 'C:\\work\\Å.txt'), false, 'non-ASCII case is not folded: only ASCII A-Z is');
  assert.equal(sameWindowsTargetPath('C:\\work\\K.exe', 'C:\\work\\K.EXE'), true, 'ASCII extension casing still folds on both sides');
  assert.equal(sameWindowsTargetPath('C:\\work\\å.txt', 'C:\\work\\å.TXT'), true, 'ASCII extension casing folds while non-ASCII stem stays exact');
  assert.equal(formatTargetLines('C:\\work\\K.exe', 'C:\\work\\k.exe'), 'C:\\work\\K.exe\n（实际文件：C:\\work\\k.exe）', 'Kelvin literal→ASCII real must disclose the actual file');
  assert.equal(formatTargetLines('C:\\work\\å.txt', 'C:\\work\\Å.txt'), 'C:\\work\\å.txt\n（实际文件：C:\\work\\Å.txt）', 'å→Angstrom real must disclose the actual file');
  assert.equal(formatTargetLines('C:\\work\\k.exe', 'C:\\work\\K.exe'), 'C:\\work\\k.exe', 'ASCII-only case differences stay the same display target');

  assert.equal(sameWindowsTargetPath('C:\\work\\SETUP.EXE', 'c:/work/setup.exe'), true);
  assert.equal(sameWindowsTargetPath('\\\\?\\C:\\work\\setup.exe', 'C:\\work\\setup.exe'), true);
  assert.equal(sameWindowsTargetPath('C:\\work\\sub\\..\\setup.exe', 'C:\\work\\setup.exe'), true, 'internal .. traversal is equivalent');
  assert.equal(sameWindowsTargetPath('C:/work/sub/.././setup.exe/', 'C:\\work\\SETUP.EXE'), true);
  assert.equal(sameWindowsTargetPath('C:\\work\\sub\\..\\..\\work\\setup.exe', 'C:\\work\\setup.exe'), true);
  assert.equal(sameWindowsTargetPath('C:\\work\\sub\\..\\setup.exe', 'C:\\other\\setup.exe'), false);
  assert.equal(sameWindowsTargetPath('C:\\work\\sub\\..\\..\\setup.exe', 'C:\\work\\setup.exe'), false, '.. traversal must not match another directory');
  assert.equal(sameWindowsTargetPath('C:\\work\\..\\work\\other.exe', 'C:\\work\\setup.exe'), false);
  assert.equal(sameWindowsTargetPath('C:\\work\\setup.exe ', 'C:\\work\\setup.exe'), false, 'trailing space is not silently accepted');
  assert.equal(sameWindowsTargetPath('C:\\work\\setup.exe.', 'C:\\work\\setup.exe'), false, 'trailing dot is not silently accepted');

  assert.equal(sameWindowsTargetPath('\\\\server\\share\\dir\\file.exe', '\\\\SERVER\\Share\\DIR\\FILE.EXE'), true, 'UNC server/share ASCII casing folds');
  assert.equal(sameWindowsTargetPath('\\\\server\\share\\a\\..\\file.exe', '\\\\server\\share\\file.exe'), true);
  assert.equal(sameWindowsTargetPath('\\\\server\\share\\file.exe', '\\\\?\\UNC\\server\\share\\file.exe'), true, 'extended uppercase UNC is equivalent');
  assert.equal(sameWindowsTargetPath('\\\\server\\share\\file.exe', '\\\\?\\unc\\server\\share\\file.exe'), true, 'extended lowercase unc prefix is equivalent');
  assert.equal(sameWindowsTargetPath('\\\\?\\unc\\SERVER\\Share\\FILE.EXE', '\\\\server\\share\\file.exe'), true);
  assert.equal(sameWindowsTargetPath('\\\\server\\share\\file.exe', '\\\\other\\share\\file.exe'), false, 'different UNC servers differ');
  assert.equal(sameWindowsTargetPath('\\\\server\\share\\file.exe', '\\\\server\\other\\file.exe'), false, 'different UNC shares differ');
  assert.equal(sameWindowsTargetPath('\\\\server\\share\\file.exe', 'C:\\server\\share\\file.exe'), false, 'UNC and drive paths differ');
});

// ---------------------------------------------------------------------------
// 唯一分类函数与直开策略
// ---------------------------------------------------------------------------

test('唯一分类函数：原 57 项可执行/宏扩展名仍全部确认，不因白名单而放宽', async () => {
  const { classifyTarget } = await loadPolicy();
  assert.equal(typeof classifyTarget, 'function');
  const guarded = [
    '.exe', '.bat', '.cmd', '.com', '.cpl', '.hta', '.js', '.jse', '.lnk', '.msc', '.msi', '.msp',
    '.pif', '.ps1', '.psm1', '.reg', '.scr', '.scf', '.url', '.vbe', '.vbs', '.wsb', '.wsf', '.wsh',
    '.jar', '.py', '.pyw', '.pyz',
    '.appinstaller', '.appref-ms', '.application', '.appx', '.appxbundle', '.msix', '.msixbundle',
    '.chm', '.xll', '.inf', '.sct', '.wsc', '.settingcontent-ms', '.diagcab', '.vb', '.ws', '.gadget', '.msu',
    '.docm', '.dotm', '.xlsm', '.xltm', '.xlam', '.pptm', '.potm', '.ppam', '.sldm', '.ppsm', '.xlsb',
  ];
  assert.equal(guarded.length, 57);
  for (const ext of guarded) {
    for (const spelling of [ext, ext.toUpperCase()]) {
      const path = `C:\\work\\sample${spelling}`;
      assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'confirm', reason: 'not-known-inert' }, spelling);
    }
  }
});

test('唯一分类函数：Visio 宏绘图、Access、shell 脚本与未知类型默认确认', async () => {
  const { classifyTarget, DIRECT_TYPES } = await loadPolicy();
  for (const ext of ['.vsdm', '.vssm', '.vstm', '.accdb', '.accde', '.sh', '.execonfig', '.xyz']) {
    const path = `C:\\work\\sample${ext}`;
    assert.equal(DIRECT_TYPES.has(ext), false, `${ext} 不在直开表`);
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'confirm', reason: 'not-known-inert' }, ext);
  }
});

test('唯一分类函数：.pps 是旧式二进制放映，不在直开或旧式豁免表，一律确认；.ppsx 仍直开', async () => {
  const { classifyTarget, DIRECT_TYPES, LEGACY_OFFICE_EXEMPT } = await loadPolicy();
  for (const spelling of ['.pps', '.PPS', '.PpS']) {
    assert.equal(DIRECT_TYPES.has(spelling.toLowerCase()), false, `${spelling} must not be in DIRECT_TYPES`);
    assert.equal(LEGACY_OFFICE_EXEMPT.has(spelling.toLowerCase()), false, `${spelling} is not one of the eight approved legacy exemptions`);
    for (const [literal, canonical] of [[`.PPS`, `.pps`], [`.pps`, `.pps`], [`.pps`, `.PpS`]]) {
      assert.deepEqual(classifyTarget({ kind: 'file', openPath: `C:\\docs\\slide${literal}`, realPath: `C:\\docs\\slide${canonical}` }), { decision: 'confirm', reason: 'not-known-inert' }, `${literal}/${canonical}`);
    }
  }
  assert.equal(DIRECT_TYPES.has('.pps'), false);
  assert.equal(LEGACY_OFFICE_EXEMPT.has('.pps'), false);
  assert.equal(DIRECT_TYPES.has('.ppsx'), true, 'OOXML macro-free slideshow .ppsx stays known-safe direct');
  for (const ext of ['.pptx', '.ppsx']) {
    const path = `C:\\docs\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'known-inert' }, ext);
  }
});

test('唯一分类函数：常见开发与工程文件全部直开，PDF/HTML/SVG 与 .mjs/.cjs 保持直开', async () => {
  const { classifyTarget, DIRECT_TYPES } = await loadPolicy();
  const added = ['.npmrc', '.nvmrc', '.prettierrc', '.eslintrc', '.dockerignore', '.gitkeep', '.map', '.snap', '.astro', '.ipynb', '.csproj', '.sln', '.gradle', '.tf', '.hcl', '.tex', '.bib', '.srt', '.vtt'];
  const direct = [...added, '.mjs', '.cjs', '.pdf', '.html', '.htm', '.xhtml', '.svg', '.mht', '.mhtml', '.md', '.ts', '.json', '.png', '.zip', '.docx', '.xlsx', '.pptx'];
  for (const ext of direct) {
    assert.equal(DIRECT_TYPES.has(ext), true, `${ext} 应在直开表`);
    const path = `C:\\work\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'known-inert' }, ext);
  }
  assert.equal(DIRECT_TYPES.has('.sh'), false);
  assert.equal(DIRECT_TYPES.has('.js'), false);
});

test('唯一分类函数：无扩展名仅当字面名与规范名都无扩展名才直开；.env 属 dotfile 扩展', async () => {
  const { classifyTarget, effectiveExtension } = await loadPolicy();
  assert.equal(effectiveExtension('C:\\work\\LICENSE'), null);
  assert.equal(effectiveExtension('C:\\work\\Makefile'), null);
  assert.equal(effectiveExtension('C:\\work\\.env'), '.env');
  assert.equal(effectiveExtension('C:\\work\\.bat'), '.bat');
  for (const name of ['LICENSE', 'Makefile', 'README']) {
    const path = `C:\\work\\${name}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'extensionless' }, name);
  }
  const mixedCases = [
    ['C:\\work\\LICENSE', 'C:\\work\\LICENSE.exe'],
    ['C:\\work\\Makefile.txt', 'C:\\work\\Makefile'],
    ['C:\\work\\Makefile', 'C:\\work\\Makefile.txt'],
    ['C:\\work\\.env', 'C:\\work\\plain'],
  ];
  for (const [literal, canonical] of mixedCases) {
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: literal, realPath: canonical }), { decision: 'confirm', reason: 'not-known-inert' }, `${literal} → ${canonical}`);
  }
  assert.deepEqual(classifyTarget({ kind: 'file', openPath: 'C:\\work\\.env', realPath: 'C:\\work\\.env' }), { decision: 'direct', reason: 'known-inert' });
  assert.deepEqual(classifyTarget({ kind: 'file', openPath: 'C:\\work\\.bat', realPath: 'C:\\work\\.bat' }), { decision: 'confirm', reason: 'not-known-inert' });
});

test('唯一分类函数：字面名与规范名双命中；旧式 Office 豁免显式保留；目录不确认；realpath 失败一律确认', async () => {
  const { classifyTarget, LEGACY_OFFICE_EXEMPT, DIRECT_TYPES } = await loadPolicy();
  const legacy = ['.doc', '.xls', '.ppt', '.dot', '.xlt', '.pot', '.xla', '.ppa'];
  for (const ext of legacy) {
    const path = `C:\\docs\\old${ext}`;
    assert.equal(DIRECT_TYPES.has(ext), false, '豁免不是已知安全');
    assert.equal(LEGACY_OFFICE_EXEMPT.has(ext), true);
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'legacy-office-exempt' }, ext);
  }
  const confirmAliases = [
    ['C:\\docs\\MACRO~1.DOC', 'C:\\docs\\macro-enabled-document.docm'],
    ['C:\\docs\\old.doc', 'C:\\docs\\old.docm'],
    ['C:\\work\\notes.txt', 'C:\\work\\payload.exe'],
    ['C:\\work\\payload.exe', 'C:\\work\\notes.txt'],
    ['C:\\work\\notes.md', 'C:\\work\\unknown.xyz'],
    ['C:\\work\\notes.txt', 'C:\\work\\noext'],
  ];
  for (const [literal, canonical] of confirmAliases) {
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: literal, realPath: canonical }), { decision: 'confirm', reason: 'not-known-inert' }, `${literal} → ${canonical}`);
  }
  assert.deepEqual(classifyTarget({ kind: 'file', openPath: 'C:\\work\\a.txt', realPath: 'C:\\work\\b.md' }), { decision: 'direct', reason: 'known-inert' });
  for (const name of ['release.exe', 'build.cmd', 'macro.DOCM', 'folder']) {
    const dir = `C:\\work\\${name}`;
    assert.deepEqual(classifyTarget({ kind: 'directory', openPath: dir, realPath: null }), { decision: 'direct', reason: 'directory' }, name);
  }
  for (const name of ['tool.exe', 'old.doc', 'notes.txt', 'MACRO~1.DOC']) {
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: `C:\\work\\${name}`, realPath: null }), { decision: 'confirm', reason: 'canonical-unresolved' }, name);
  }
});

// ---------------------------------------------------------------------------
// 服务端唯一解析：单次 stat + 可选 realpath，无指纹/无 BigInt/无两次 stat
// ---------------------------------------------------------------------------

test('捕获：resolve 契约只含无指纹快照字段，不返回 executable/fingerprint', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'setup.exe');
    writeFileSync(file, 'synthetic');
    const snap = await capture(file);
    assert.equal(snap.exists, true);
    assert.equal(snap.kind, 'file');
    assert.equal(snap.decision, 'confirm');
    assert.equal(snap.reason, 'not-known-inert');
    assert.equal(snap.path, win32.normalize(file));
    assert.ok(snap.realPath && snap.realPath.toLowerCase() === file.toLowerCase());
    assert.deepEqual(Object.keys(snap).sort(), ['decision', 'directory', 'exists', 'kind', 'path', 'realPath', 'reason'].sort());
    assert.equal('fingerprint' in snap, false);
    assert.equal('executable' in snap, false);
    const parsed = resolveLocalPath.output.parse(snap);
    assert.equal(parsed.decision, 'confirm');
    assert.equal(parsed.reason, 'not-known-inert');
    assert.equal('executable' in parsed, false);
    assert.equal('fingerprint' in parsed, false);
  });
});

test('捕获：真实 NTFS 8.3 短名指向宏文档仍确认；目录名 release.exe 直开；尾分隔符清理后仍判可执行', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const longDoc = join(dir, 'macro-enabled-document.docm');
    writeFileSync(longDoc, 'synthetic');
    const realLong = realpathSync.native(longDoc);
    const shortPath = shortPathOf(realLong);
    assert.match(basename(shortPath), /~\d/);
    assert.equal(win32.extname(basename(shortPath)).toLowerCase(), '.doc');
    const short = await capture(shortPath);
    assert.equal(short.path, win32.normalize(shortPath));
    assert.equal(short.decision, 'confirm');
    assert.ok(short.realPath && basename(short.realPath).toLowerCase() === basename(realLong).toLowerCase());

    const exeDir = join(dir, 'release.exe');
    const trailingDir = await capture(`${shortPath}\\`);
    assert.equal(trailingDir.path, win32.normalize(shortPath), '尾分隔符在快照 path 中清理');
    assert.equal(trailingDir.decision, 'confirm');
    // Make a real directory whose name ends in an executable extension.
    const { mkdirSync } = await import('node:fs');
    mkdirSync(exeDir);
    const directory = await capture(exeDir);
    assert.equal(directory.kind, 'directory');
    assert.equal(directory.decision, 'direct');
    assert.equal(directory.reason, 'directory');
    assert.equal(directory.realPath, null);
  });
});

test('捕获：realpath EACCES 时单次失败降级 canonical-unresolved，不重试；正常 .txt 直开', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const setup = join(dir, 'setup.exe');
    const notes = join(dir, 'report.txt');
    const legacy = join(dir, 'old.doc');
    for (const file of [setup, notes, legacy]) writeFileSync(file, 'synthetic');
    let calls = 0;
    const failing = async () => { calls += 1; throw Object.assign(new Error('realpath denied'), { code: 'EACCES' }); };
    const deniedExe = await capture(`${setup}\\`, { realpathNative: failing });
    assert.equal(calls, 1, '只调用一次 realpath.native，无指纹重试');
    assert.equal(deniedExe.path, win32.normalize(setup));
    assert.equal(deniedExe.realPath, null);
    assert.equal(deniedExe.decision, 'confirm');
    assert.equal(deniedExe.reason, 'canonical-unresolved');
    for (const file of [notes, legacy]) {
      const denied = await capture(file, { realpathNative: failing });
      assert.equal(denied.decision, 'confirm', `${basename(file)} realpath 失败仍确认`);
      assert.equal(denied.reason, 'canonical-unresolved');
    }
    const normalNotes = await capture(notes);
    assert.equal(normalNotes.decision, 'direct');
    assert.equal(normalNotes.reason, 'known-inert');
  });
});

test('捕获：文件尾分隔符清理为无装饰字面路径；ADS（含真实 named stream）、尾随点与尾随空格仍被拒绝', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'setup.exe');
    writeFileSync(file, 'synthetic');
    await assert.rejects(capture(`${file}::$DATA`), /冒号/);
    await assert.rejects(capture(`${file}:r6stream`), /冒号/);
    await assert.rejects(capture(`${file}::`), /冒号/);
    await assert.rejects(capture(`${file}.`), /点号或空格/);
    await assert.rejects(capture(`${file} `), /点号或空格/);
    await assert.rejects(capture(join(dir, 'trailing-dot-dir.', 'setup.exe')), /点号或空格/);
    for (const decorated of [`${file}\\`, `${file}\\\\`, `${file}/`, `${file}///`]) {
      const clean = await capture(decorated);
      assert.equal(clean.exists, true, decorated);
      assert.equal(clean.path, win32.normalize(file), `尾分隔符清理为同一字面路径：${decorated}`);
      assert.equal(clean.kind, 'file');
      assert.equal(clean.decision, 'confirm');
      assert.equal(clean.reason, 'not-known-inert');
    }
    const missing = await capture(join(dir, 'missing.txt'));
    assert.equal(missing.exists, false);
    assert.equal(missing.code, 'ENOENT');
  });
});

// ---------------------------------------------------------------------------
// 打开：无状态 fresh 分类与 confirmedTarget 比对
// ---------------------------------------------------------------------------

test('打开：confirm 目标缺 confirmedTarget 要求确认且零启动；带与真实目标一致的 confirmedTarget 才启动字面路径', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    writeFileSync(exe, 'synthetic');
    const snap = await capture(exe);
    const { launched, launch } = launcher();
    await assert.rejects(openLocalPathWithDeps({ path: exe }, { launch }), (error) => {
      assert.match(error.message, /打开此文件需要先在界面中确认/);
      assert.ok(error.message.includes(snap.path));
      assert.equal(error.message.includes('实际文件'), false);
      return true;
    });
    assert.deepEqual(launched, []);
    const opened = await openLocalPathWithDeps({ path: exe, confirmedTarget: snap.realPath ?? snap.path }, { launch });
    assert.deepEqual(opened, { path: snap.path, kind: 'file' });
    assert.deepEqual(launched, [{ path: snap.path, kind: 'file' }]);
  });
});

test('打开：直开文件不需要 confirmedTarget；解析与打开之间持续写入的 .log 仍能打开', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const logFile = join(dir, 'build.log');
    writeFileSync(logFile, 'line 0\n');
    const snap = await capture(logFile);
    assert.equal(snap.decision, 'direct');
    assert.equal(snap.reason, 'known-inert');
    const { launched, launch } = launcher();
    let ticks = 0;
    const timer = setInterval(() => { try { appendFileSync(logFile, `tick ${++ticks}\n`); } catch { /* cleanup race */ } }, 1);
    try {
      appendFileSync(logFile, 'write between capture and open\n');
      await delay(12);
      appendFileSync(logFile, 'still being written during open\n');
      assert.deepEqual(await openLocalPathWithDeps({ path: logFile }, { launch }), { path: snap.path, kind: 'file' });
      assert.deepEqual(launched, [{ path: snap.path, kind: 'file' }]);
      await delay(6);
      assert.ok(ticks >= 2, 'writer was active during the open window');
    } finally { clearInterval(timer); }
  });
});

test('打开：确认后符号链接改指另一文件则拒绝零启动；改为指向新目标后才允许打开字面链接', { skip: WINDOWS_ONLY }, async (t) => {
  await withTempDir(async (dir) => {
    const targetA = join(dir, 'notes-a.txt');
    const targetB = join(dir, 'notes-b.txt');
    const link = join(dir, 'report.exe');
    writeFileSync(targetA, 'A');
    writeFileSync(targetB, 'B');
    try { symlinkSync(targetA, link, 'file'); } catch (error) {
      if (error?.code === 'EPERM' || error?.code === 'EACCES') { t.skip(`file symlink creation unavailable: ${error.code}`); return; }
      throw error;
    }
    const snap = await capture(link);
    assert.equal(snap.decision, 'confirm');
    assert.equal(snap.path, win32.normalize(link));
    assert.ok(snap.realPath && snap.realPath.toLowerCase() === realpathSync.native(targetA).toLowerCase());
    const confirmedTargetA = snap.realPath;
    // Retarget the symlink to a different real file after consent.
    rmSync(link);
    symlinkSync(targetB, link, 'file');
    const { launched, launch } = launcher();
    await assert.rejects(openLocalPathWithDeps({ path: link, confirmedTarget: confirmedTargetA }, { launch }), new RegExp(CHANGED));
    assert.deepEqual(launched, [], '改指后的不同实际目标不能沿用旧确认');
    const freshB = await capture(link);
    assert.ok(freshB.realPath && freshB.realPath.toLowerCase() === realpathSync.native(targetB).toLowerCase());
    await openLocalPathWithDeps({ path: link, confirmedTarget: freshB.realPath ?? freshB.path }, { launch });
    assert.deepEqual(launched, [{ path: snap.path, kind: 'file' }], '仍打开字面链接名而非 realPath');
  });
});

test('打开：确认后符号链接改指到仅在 Unicode 折叠下相同的 k/K 或 å/Å 目标仍拒绝零启动', { skip: WINDOWS_ONLY }, async (t) => {
  await withTempDir(async (dir) => {
    const scenarios = [
      { confirmedName: 'k.exe', impostorName: 'K.exe' },
      { confirmedName: 'å.txt', impostorName: 'Å.txt' },
    ];
    for (const [index, { confirmedName, impostorName }] of scenarios.entries()) {
      const confirmedPath = join(dir, confirmedName);
      const impostorPath = join(dir, impostorName);
      const link = join(dir, `report-${index}.exe`);
      writeFileSync(confirmedPath, 'confirmed synthetic content');
      writeFileSync(impostorPath, 'different synthetic content at a distinct NTFS name');
      try { symlinkSync(confirmedPath, link, 'file'); } catch (error) {
        if (error?.code === 'EPERM' || error?.code === 'EACCES') { t.skip(`file symlink creation unavailable: ${error.code}`); return; }
        throw error;
      }
      const snap = await capture(link);
      assert.equal(snap.decision, 'confirm');
      assert.ok(snap.realPath);
      assert.equal(basename(snap.realPath), confirmedName, 'fixture confirmed target keeps its exact NTFS spelling');
      const confirmedTarget = snap.realPath;
      // Retarget the same confirmed link to a name that differs only by a Unicode compatibility character.
      rmSync(link);
      symlinkSync(impostorPath, link, 'file');
      const { launched, launch } = launcher();
      await assert.rejects(openLocalPathWithDeps({ path: link, confirmedTarget }, { launch }), new RegExp(CHANGED), `confirmed ${confirmedName} must not authorize ${impostorName}`);
      assert.deepEqual(launched, [], `${impostorName} never launches under the old confirmation witness`);
      const fresh = await capture(link);
      assert.ok(fresh.realPath);
      assert.equal(basename(fresh.realPath), impostorName);
      assert.equal(sameWindowsTargetPath(confirmedTarget, fresh.realPath), false);
      await openLocalPathWithDeps({ path: link, confirmedTarget: fresh.realPath }, { launch });
      assert.deepEqual(launched, [{ path: snap.path, kind: 'file' }], 'only a fresh confirmation of the new target opens the literal link');
    }
  });
});

test('打开：confirmedTarget 的大小写、分隔符、尾分隔符或扩展前缀不同但 Windows 等价时可打开；不同目标拒绝', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    writeFileSync(exe, 'synthetic');
    const snap = await capture(exe);
    const actual = snap.realPath ?? snap.path;
    const variants = [
      actual,
      actual.toLowerCase(),
      actual.toUpperCase(),
      actual.replace(/\\/g, '/'),
      `${actual.replace(/\\/g, '/')}/`,
      `\\\\?\\${actual}`,
      `${win32.dirname(actual)}\\.\\${basename(actual)}`,
      `${win32.dirname(actual)}\\sub\\..\\${basename(actual)}`,
      `${win32.dirname(actual)}\\sub\\nested\\..\\..\\${basename(actual)}`,
      `${win32.dirname(actual)}\\sub\\..\\..\\${basename(win32.dirname(actual))}\\${basename(actual)}`,
    ];
    for (const confirmedTarget of variants) {
      const { launched, launch } = launcher();
      await openLocalPathWithDeps({ path: exe, confirmedTarget }, { launch });
      assert.deepEqual(launched, [{ path: snap.path, kind: 'file' }], confirmedTarget);
    }
    const { launched, launch } = launcher();
    const other = join(dir, 'other.exe');
    await assert.rejects(openLocalPathWithDeps({ path: exe, confirmedTarget: other }, { launch }), new RegExp(CHANGED));
    await assert.rejects(openLocalPathWithDeps({ path: exe, confirmedTarget: join(dir, 'other') }, { launch }), new RegExp(CHANGED));
    assert.deepEqual(launched, []);
  });
});

test('打开：同一路径内容被替换不拦截（已知边界），不比较大小/修改时间', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'installer.exe');
    writeFileSync(exe, 'version A');
    const snap = await capture(exe);
    assert.equal(snap.decision, 'confirm');
    const confirmedTarget = snap.realPath ?? snap.path;
    // Replace with a new file (new inode, size, mtime) at exactly the same path.
    const replacement = join(dir, 'replacement.tmp');
    writeFileSync(replacement, 'completely different content, much longer than before');
    renameSync(replacement, exe);
    const { launched, launch } = launcher();
    await openLocalPathWithDeps({ path: exe, confirmedTarget }, { launch });
    assert.deepEqual(launched, [{ path: snap.path, kind: 'file' }], '用户同意的是打开这个路径，内容替换属已知边界');
  });
});

test('打开：旧客户端只发 confirmed:true 且无 confirmedTarget 时提示刷新界面零启动；直开类型不受影响；缺目标无旧布尔要求确认', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const exe = join(dir, 'setup.exe');
    const log = join(dir, 'build.log');
    writeFileSync(exe, 'synthetic');
    writeFileSync(log, 'line\n');
    const { launched, launch } = launcher();
    await assert.rejects(openLocalPathWithDeps({ path: exe, confirmed: true }, { launch }), (error) => {
      assert.equal(error.message, REFRESH);
      assert.match(error.message, /刷新界面/);
      return true;
    });
    assert.deepEqual(launched, []);
    await assert.rejects(openLocalPathWithDeps({ path: exe }, { launch }), /打开此文件需要先在界面中确认/);
    await assert.rejects(openLocalPathWithDeps({ path: exe, confirmedTarget: '' }, { launch }), /打开此文件需要先在界面中确认/);
    assert.deepEqual(launched, []);
    // Old or new client opening a direct type without a target works unchanged.
    assert.deepEqual(await openLocalPathWithDeps({ path: log, confirmed: true }, { launch }), { path: win32.normalize(log), kind: 'file' });
    assert.deepEqual(launched, [{ path: win32.normalize(log), kind: 'file' }]);
  });
});

test('打开：fresh 判定为直开（含原本确认类型换成目录/白名单）直接打开；缺失路径沿用既有错误', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const dirNamedExe = join(dir, 'release.exe');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(dirNamedExe);
    const { launched, launch } = launcher();
    assert.deepEqual(await openLocalPathWithDeps({ path: dirNamedExe }, { launch }), { path: win32.normalize(dirNamedExe), kind: 'directory' });
    assert.deepEqual(launched, [{ path: win32.normalize(dirNamedExe), kind: 'directory' }]);

    // A literal .txt that used to resolve to a non-whitelisted payload is confirm; once the same
    // link resolves to a .txt target, both names are whitelisted and fresh open is direct with no witness.
    const notes = join(dir, 'notes.txt');
    const payload = join(dir, 'payload.exe');
    const chameleon = join(dir, 'report.txt');
    writeFileSync(notes, 'innocent notes');
    writeFileSync(payload, 'synthetic payload, never launched');
    symlinkSync(payload, chameleon, 'file');
    const originallyConfirm = await capture(chameleon);
    assert.equal(originallyConfirm.decision, 'confirm');
    assert.equal(originallyConfirm.reason, 'not-known-inert');
    assert.ok(originallyConfirm.realPath && basename(originallyConfirm.realPath) === 'payload.exe');
    rmSync(chameleon);
    symlinkSync(notes, chameleon, 'file');
    const nowDirect = await capture(chameleon);
    assert.equal(nowDirect.decision, 'direct');
    assert.equal(nowDirect.reason, 'known-inert');
    assert.deepEqual(await openLocalPathWithDeps({ path: chameleon }, { launch }), { path: win32.normalize(chameleon), kind: 'file' }, 'fresh whitelisted target opens without confirmedTarget');
    assert.deepEqual(launched.at(-1), { path: win32.normalize(chameleon), kind: 'file' });
    await assert.rejects(openLocalPathWithDeps({ path: join(dir, 'no-such-file.txt') }, { launch }), /目录或文件不存在，或无法访问/);
    assert.equal(launched.length, 2);
  });
});

test('打开：注入 realpath EACCES 时普通 report.txt 由直开改确认；确认目标为清洁 path 后仍可打开清洁字面路径', { skip: WINDOWS_ONLY }, async () => {
  await withTempDir(async (dir) => {
    const notes = join(dir, 'report.txt');
    const trailingSetup = join(dir, 'setup.exe');
    writeFileSync(notes, 'notes');
    writeFileSync(trailingSetup, 'synthetic');
    const deniedNotes = await capture(`${notes}\\`, { realpathNative: failingRealpath });
    assert.equal(deniedNotes.path, win32.normalize(notes));
    assert.equal(deniedNotes.realPath, null);
    assert.equal(deniedNotes.decision, 'confirm');
    assert.equal(deniedNotes.reason, 'canonical-unresolved');
    const { launched, launch } = launcher();
    const deps = { launch, realpathNative: failingRealpath };
    await assert.rejects(openLocalPathWithDeps({ path: `${notes}\\` }, deps), /打开此文件需要先在界面中确认/);
    await openLocalPathWithDeps({ path: `${notes}\\`, confirmedTarget: deniedNotes.path }, deps);
    assert.deepEqual(launched, [{ path: win32.normalize(notes), kind: 'file' }], '确认目标为 path，启动清洁无尾分隔符字面路径');

    const deniedExe = await capture(`${trailingSetup}\\`, { realpathNative: failingRealpath });
    await openLocalPathWithDeps({ path: `${trailingSetup}\\`, confirmedTarget: deniedExe.path }, deps);
    assert.deepEqual(launched.at(-1), { path: win32.normalize(trailingSetup), kind: 'file' });
  });
});

test('RPC 契约：resolve 输出无 executable/指纹；open 接受 confirmedTarget 并保留旧 confirmed 仅作识别', () => {
  const snap = {
    exists: true, path: 'C:\\work\\a.exe', directory: 'C:\\work', kind: 'file', realPath: 'C:\\work\\a.exe',
    decision: 'confirm', reason: 'not-known-inert',
  };
  const parsedResolve = resolveLocalPath.output.parse(snap);
  assert.deepEqual(parsedResolve, snap);
  assert.equal('executable' in parsedResolve, false);
  assert.equal('fingerprint' in parsedResolve, false);
  const parsedOpen = openLocalPath.input.parse({ path: snap.path, confirmedTarget: snap.realPath });
  assert.deepEqual(parsedOpen, { path: snap.path, confirmedTarget: snap.realPath });
  assert.equal(openLocalPath.input.parse({ path: snap.path, confirmedTarget: snap.realPath }).confirmed, undefined);
  assert.equal(openLocalPath.input.parse({ path: snap.path, confirmed: true }).confirmed, true);
});

// ---------------------------------------------------------------------------
// 客户端：只展示快照、只回传 path 与 confirmedTarget，不含本地判定/指纹
// ---------------------------------------------------------------------------

function snapshot(path, extra = {}) {
  return { exists: true, path, directory: win32.dirname(path), kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert', ...extra };
}

function clickHarness(options = {}) {
  let handler;
  const asks = [];
  const opens = [];
  const errors = [];
  const doc = {
    addEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); handler = fn; },
    removeEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); handler = undefined; },
  };
  const cleanup = installClickExplorer({
    openPath: async (...args) => { opens.push(args); if (options.openError) throw options.openError; },
    resolvePath: async (path) => options.resolve(path),
  }, {
    document: doc,
    desktop: { platform: 'win32', editor: {} },
    showError: (message) => errors.push(message),
    confirm: async (message) => { asks.push(message); return options.confirm ? options.confirm(message) : true; },
    replayClick: () => {},
  });
  const anchor = (href) => ({
    getAttribute: () => href, isConnected: true,
    closest: (selector) => selector === 'a[href]' ? anchor(href) : { 'data-message-id': 'm1' },
  });
  const click = (href) => {
    handler?.({
      isTrusted: true, button: 0, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      target: { closest: (selector) => selector === 'a[href]' ? anchor(href) : { 'data-message-id': 'm1' } },
      preventDefault() {}, stopImmediatePropagation() {},
    });
  };
  return { asks, opens, errors, click, cleanup };
}

const flush = async () => { await new Promise((resolve) => setImmediate(resolve)); await new Promise((resolve) => setImmediate(resolve)); };

test('客户端：confirm 展示新文案（literal+actual+末行），取消零打开，接受只回传 path 与 confirmedTarget=realPath', async () => {
  const literal = 'C:\\work\\report.exe';
  const actual = 'C:\\work\\really-a-benign-notes.txt';
  const resolved = snapshot(literal, { realPath: actual, decision: 'confirm', reason: 'not-known-inert' });
  const expected = `${TITLE}\n${literal}\n（实际文件：${actual}）\n${WARNING}`;
  const declined = clickHarness({ resolve: () => resolved, confirm: () => false });
  declined.click('C:/work/report.exe');
  await flush();
  assert.deepEqual(declined.asks, [expected]);
  assert.deepEqual(declined.opens, [], '取消不得调用打开 RPC');
  assert.deepEqual(declined.errors, []);
  declined.cleanup();

  const accepted = clickHarness({ resolve: () => resolved, confirm: () => true });
  accepted.click('C:/work/report.exe');
  await flush();
  assert.deepEqual(accepted.asks, [expected]);
  assert.deepEqual(accepted.opens, [[literal, actual]], '仅回传 path 与确认框展示的实际目标，不发送布尔/指纹');
  accepted.cleanup();
});

test('客户端：普通 .exe 规范名与字面名相同只展示一行；confirmedTarget 为 realPath', async () => {
  const exe = 'C:\\work\\setup.exe';
  const h = clickHarness({ resolve: () => snapshot(exe, { decision: 'confirm', reason: 'not-known-inert' }) });
  h.click('C:/work/setup.exe');
  await flush();
  assert.deepEqual(h.asks, [`${TITLE}\n${exe}\n${WARNING}`]);
  assert.deepEqual(h.opens, [[exe, exe]]);
  assert.ok(!h.asks[0].includes('实际文件'));
  h.cleanup();
});

test('客户端：直开不弹确认且只发 path；完全听服务端 decision，不做本地扩展名推断', async () => {
  const direct = clickHarness({ resolve: (path) => snapshot(path) });
  for (const href of ['C:/work/report.txt', 'C:/work/build.log', 'C:/work/notes', 'C:/work/sheet.pdf', 'C:/work/page.SVG', 'C:/work/mod.mjs']) {
    direct.click(href);
    await flush();
  }
  assert.deepEqual(direct.asks, []);
  assert.deepEqual(direct.opens, [
    ['C:\\work\\report.txt'], ['C:\\work\\build.log'], ['C:\\work\\notes'], ['C:\\work\\sheet.pdf'], ['C:\\work\\page.SVG'], ['C:\\work\\mod.mjs'],
  ]);
  direct.cleanup();

  // Contradictory server answers prove there is no client-side extension mirror.
  const exeLooksActive = 'C:\\work\\tool.exe';
  const fromServerDirect = clickHarness({ resolve: () => snapshot(exeLooksActive, { decision: 'direct', reason: 'known-inert' }) });
  fromServerDirect.click('C:/work/tool.exe');
  await flush();
  assert.deepEqual(fromServerDirect.asks, []);
  assert.deepEqual(fromServerDirect.opens, [[exeLooksActive]]);
  fromServerDirect.cleanup();

  const txtLooksInert = 'C:\\work\\notes.txt';
  const fromServerConfirm = clickHarness({ resolve: () => snapshot(txtLooksInert, { realPath: null, decision: 'confirm', reason: 'canonical-unresolved' }) });
  fromServerConfirm.click('C:/work/notes.txt');
  await flush();
  assert.deepEqual(fromServerConfirm.asks, [`${TITLE}\n${txtLooksInert}\n${WARNING}`]);
  assert.deepEqual(fromServerConfirm.opens, [[txtLooksInert, txtLooksInert]], 'realPath 为 null 时 confirmedTarget 用 path');
  fromServerConfirm.cleanup();
});

test('客户端：缺 decision/realPath/reason 等不完整响应走协议错误提示，不弹确认不打开', async () => {
  for (const bad of [
    { exists: true, path: 'C:\\work\\report.pdf', directory: 'C:\\work', kind: 'file' },
    { exists: true, path: 'C:\\work\\report.pdf', directory: 'C:\\work', kind: 'file', realPath: null, reason: 'known-inert' },
    { exists: true, path: 'C:\\work\\report.pdf', directory: 'C:\\work', kind: 'file', realPath: null, decision: 'maybe', reason: 'known-inert' },
    { exists: true, path: 'C:\\work\\report.pdf', directory: 'C:\\work', kind: 'file', realPath: null, decision: 'direct', reason: 'unknown-reason' },
    { exists: true, path: 'C:\\work\\report.pdf', directory: 'C:\\work', kind: 'file', realPath: undefined, decision: 'direct', reason: 'known-inert' },
  ]) {
    const h = clickHarness({ resolve: () => bad });
    h.click('C:/work/report.pdf');
    await flush();
    assert.deepEqual(h.asks, [], JSON.stringify(bad));
    assert.deepEqual(h.opens, [], JSON.stringify(bad));
    assert.equal(h.errors.length, 1, JSON.stringify(bad));
    assert.match(h.errors[0], /无法用系统默认程序打开/);
    assert.match(h.errors[0], /信息不完整/);
    assert.match(h.errors[0], /刷新界面/);
    h.cleanup();
  }
});
