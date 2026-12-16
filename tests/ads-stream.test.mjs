import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseLinkTarget } from '../shared/local-path.ts';
import { inspectLocalPath, probeLocalPath } from '../server/local-path.ts';
import { openLocalPathWithDeps } from '../server/open-path.ts';
import { isExecutablePath } from '../client/gesture.ts';

// Test-only adapter over the production entry (parseLocalPath is no longer exported).
const parseLocalPath = (href, mappings = []) => parseLinkTarget(href, mappings)?.path ?? null;

// A3-4.1 (deep-audit-r6 group3 §4.1): an NTFS alternate-data-stream suffix
// (`::$DATA`, `::$INDEX_ALLOCATION`, any `:stream`) used to survive parsing and
// server validation, so an executable link bypassed the open-confirmation guard
// and stat still hit the real file. Unified contract: after the drive prefix
// `^[a-zA-Z]:[\\/]` (and after stripping valid numeric `:line` / `:line:col`
// references in the shared parser) a Windows local path must contain no further
// colon. The shared layer hands such links back to Paseo (null); the server
// layer rejects them independently with an explicit Chinese error because the
// resolve/open RPCs accept arbitrary client strings.

const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：ADS 流后缀的服务端校验依赖 Windows 文件系统';
const ADS_ERROR = /冒号|ADS/;

test('A3-4.1: parseLinkTarget rejects every ADS stream suffix after the drive prefix', () => {
  for (const href of [
    'E:\\tools\\setup.exe::$DATA',
    'E:\\tools\\setup.exe::$INDEX_ALLOCATION',
    'E:\\tools\\setup.exe:r6stream',
    'E:/tools/setup.exe::$DATA',
    'E:/tools/setup.exe:r6stream',
    'file:///E:/tools/setup.exe::$DATA',
    'file:///E:/tools/setup.exe:r6stream',
    'file:/E:/tools/setup.exe::$DATA',
    // A percent-encoded colon decodes to a stream suffix after line stripping.
    'E:/tools/setup.exe%3Ar6stream',
    'E:/tools/setup.exe%3A%24DATA',
    // Empty stream name and a stream directly after a directory component.
    'E:\\tools\\setup.exe::',
    'E:\\tools\\:r6stream',
    'E:\\tools\\setup.exe:12:r6stream',
  ]) {
    assert.equal(parseLinkTarget(href), null, href);
    assert.equal(parseLocalPath(href), null, href);
  }
});

test('A3-4.1 control: valid numeric line/column references still parse to the base path', () => {
  for (const href of [
    'E:\\tools\\setup.exe:12',
    'E:\\tools\\setup.exe:12:3',
    'E:\\tools\\setup.exe:12:3-20:5',
    'E:/tools/setup.exe:12-20',
    'file:///E:/tools/setup.exe:12:3',
  ]) {
    assert.deepEqual(parseLinkTarget(href), { path: 'E:\\tools\\setup.exe', linuxPath: null }, href);
  }
  // The drive root itself carries no second colon and stays valid.
  assert.deepEqual(parseLinkTarget('E:\\'), { path: 'E:\\', linuxPath: null });
  assert.deepEqual(parseLinkTarget('E:/tools/'), { path: 'E:\\tools\\', linuxPath: null });
});

test('A3-4.1: Linux mappings cannot smuggle a stream suffix into the Windows path', () => {
  const mappings = [{ linux: '/e/', windows: 'E:\\' }];
  for (const href of [
    '/e/tools/setup.exe:r6stream',
    '/e/tools/setup.exe::$DATA',
    '/e/tools/setup.exe%3Ar6stream',
  ]) {
    assert.equal(parseLinkTarget(href, mappings), null, href);
  }
  // Controls: a clean mapped path and a mapped numeric line reference still work.
  assert.deepEqual(parseLinkTarget('/e/tools/setup.exe', mappings), {
    path: 'E:\\tools\\setup.exe',
    linuxPath: '/e/tools/setup.exe',
  });
  assert.deepEqual(parseLinkTarget('/e/tools/setup.exe:12:3', mappings), {
    path: 'E:\\tools\\setup.exe',
    linuxPath: '/e/tools/setup.exe',
  });
});

test('A3-4.1: the executable-confirmation bypass is broken at the parse root', () => {
  // The plain base name still triggers the confirmation guard...
  assert.equal(isExecutablePath('E:\\tools\\setup.exe'), true);
  // ...but an ADS-suffixed href never resolves to a local path, so the gesture
  // layer never reaches the extension guard with a stream-suffixed name and the
  // click stays with Paseo's own link handling.
  assert.equal(parseLocalPath('E:\\tools\\setup.exe::$DATA'), null);
  assert.equal(parseLocalPath('E:\\tools\\setup.exe:r6stream'), null);
});

test('A3-4.1: probeLocalPath/inspectLocalPath reject ADS suffixes even when stat would hit', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-ads-'));
  const file = join(dir, 'setup.exe');
  try {
    await writeFile(file, 'fixture');
    // A real named stream in a throwaway temp directory: stat hits it, which is
    // exactly why validation must reject before touching the file system.
    await writeFile(`${file}:r6stream`, 'stream payload');
    for (const suffix of ['::$DATA', ':r6stream']) {
      const ads = `${file}${suffix}`;
      await assert.rejects(probeLocalPath({ path: ads }), ADS_ERROR, ads);
      await assert.rejects(inspectLocalPath({ path: ads }), ADS_ERROR, ads);
    }
    // Control: the base file still resolves normally.
    const base = await probeLocalPath({ path: file });
    assert.equal(base.exists, true);
    assert.equal(base.kind, 'file');
    assert.equal(base.path, file);
  } finally {
    await unlink(`${file}:r6stream`).catch(() => {});
    await unlink(file);
    await rmdir(dir);
  }
});

test('A3-4.1: the server rejects any colon after the drive, including numeric ones', { skip: WINDOWS_ONLY }, async () => {
  // The RPC boundary accepts arbitrary client strings and does not strip line
  // references (the shared parser already did); a second colon is always fatal.
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-ads-'));
  const file = join(dir, 'a.txt');
  try {
    await writeFile(file, 'fixture');
    for (const suffix of [':12', ':12:3', '::', ':r6stream', '::$DATA']) {
      await assert.rejects(probeLocalPath({ path: `${file}${suffix}` }), ADS_ERROR, suffix);
      await assert.rejects(inspectLocalPath({ path: `${file}${suffix}` }), ADS_ERROR, suffix);
    }
    // Forward slashes and an uppercase drive letter take the same rule.
    await assert.rejects(probeLocalPath({ path: file.replace(/\\/g, '/') + ':r6stream' }), ADS_ERROR);
    // Control: the plain file still resolves.
    assert.equal((await probeLocalPath({ path: file })).exists, true);
  } finally {
    await unlink(file);
    await rmdir(dir);
  }
});

test('A3-4.1: openLocalPathWithDeps refuses ADS paths before launching anything', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-ads-'));
  const file = join(dir, 'setup.exe');
  try {
    await writeFile(file, 'fixture');
    await writeFile(`${file}:r6stream`, 'stream payload');
    const launched = [];
    const deps = { launch: async (path, kind) => { launched.push({ path, kind }); } };
    await assert.rejects(openLocalPathWithDeps({ path: `${file}::$DATA` }, deps), ADS_ERROR);
    await assert.rejects(openLocalPathWithDeps({ path: `${file}:r6stream` }, deps), ADS_ERROR);
    assert.deepEqual(launched, []);
    // Control: the base file still goes through the injected launcher.
    const result = await openLocalPathWithDeps({ path: file, confirmed: true }, deps);
    assert.equal(result.kind, 'file');
    assert.equal(launched.length, 1);
    assert.equal(launched[0].path, file);
  } finally {
    await unlink(`${file}:r6stream`).catch(() => {});
    await unlink(file);
    await rmdir(dir);
  }
});
