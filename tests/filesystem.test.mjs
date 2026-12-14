import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectLocalPath, probeLocalPath } from '../server/local-path.ts';

// The server only resolves Windows drive paths (see `normalizeAndValidatePath`
// in server/local-path.ts), and these cases stat real files and folders.
const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：server/local-path.ts 在非 win32 平台直接拒绝本地路径';
const NON_WINDOWS_ONLY = process.platform === 'win32' && '仅非 Windows：固定“本地路径仅支持 Windows”的服务端契约';

test('resolves real directories and literal filenames, and rejects missing/relative paths', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-'));
  const file = join(dir, '中文 空格%20.md');
  try {
    await writeFile(file, 'fixture');
    assert.deepEqual(await inspectLocalPath({ path: dir }), { path: dir, directory: dir, kind: 'directory' });
    assert.deepEqual(await inspectLocalPath({ path: file }), { path: file, directory: dir, kind: 'file' });
    await assert.rejects(inspectLocalPath({ path: join(dir, 'missing') }), /不存在/);
    await assert.rejects(inspectLocalPath({ path: '../relative' }), /绝对路径/);
  } finally { await unlink(file); await rmdir(dir); }
});

test('probeLocalPath returns structured result for real file, directory and missing paths', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-'));
  const file = join(dir, 'probe.md');
  try {
    await writeFile(file, 'fixture');

    const fileResult = await probeLocalPath({ path: file });
    assert.equal(fileResult.exists, true);
    assert.equal(fileResult.path, file);
    assert.equal(fileResult.directory, dir);
    assert.equal(fileResult.kind, 'file');

    const dirResult = await probeLocalPath({ path: dir });
    assert.equal(dirResult.exists, true);
    assert.equal(dirResult.path, dir);
    assert.equal(dirResult.directory, dir);
    assert.equal(dirResult.kind, 'directory');

    const missing = join(dir, 'missing.txt');
    const missingResult = await probeLocalPath({ path: missing });
    assert.equal(missingResult.exists, false);
    assert.equal(missingResult.path, missing);
    assert.equal(missingResult.code, 'ENOENT');
  } finally { await unlink(file); await rmdir(dir); }
});

test('probeLocalPath rejects invalid drive paths', { skip: WINDOWS_ONLY }, async () => {
  await assert.rejects(probeLocalPath({ path: 'C:relative' }), /绝对路径/);
  await assert.rejects(probeLocalPath({ path: 'relative' }), /绝对路径/);
});

test('probeLocalPath rejects components Windows would silently strip', { skip: WINDOWS_ONLY }, async () => {
  // `stat('C:\\work\\setup.exe.')` would hit setup.exe, so the server refuses the
  // link before it can bypass the client's executable confirmation.
  for (const path of [
    'C:\\work\\setup.exe.',
    'C:\\work\\foo .cmd.\\note.txt',
    'C:\\work\\dir.\\a.txt',
    'C:\\work\\dir \\a.txt',
  ]) {
    await assert.rejects(probeLocalPath({ path }), /点号或空格/, path);
    await assert.rejects(inspectLocalPath({ path }), /点号或空格/, path);
  }
});

test('off Windows the server refuses every local path before touching the file system', { skip: NON_WINDOWS_ONLY }, async () => {
  // Product contract: this plugin only opens Windows paths. A drive-looking
  // path, a relative path and a path that really exists here must all be
  // refused with the same explicit message instead of being resolved.
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-'));
  try {
    for (const path of ['C:\\Windows', 'C:relative', '../relative', dir]) {
      await assert.rejects(probeLocalPath({ path }), /仅支持 Windows 本地路径/, path);
      await assert.rejects(inspectLocalPath({ path }), /仅支持 Windows 本地路径/, path);
    }
  } finally { await rmdir(dir); }
});
