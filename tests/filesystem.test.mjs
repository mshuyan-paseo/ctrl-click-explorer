import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { captureTarget } from '../server/local-path.ts';

// The server only resolves Windows drive paths, and these cases stat real files and folders.
const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：server/local-path.ts 在非 win32 平台直接拒绝本地路径';
const NON_WINDOWS_ONLY = process.platform === 'win32' && '仅非 Windows：固定“本地路径仅支持 Windows”的服务端契约';

test('captureTarget resolves real directories and literal filenames, and rejects missing/relative paths', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-'));
  const file = join(dir, '中文 空格%20.md');
  try {
    await writeFile(file, 'fixture');
    assert.deepEqual(await captureTarget({ path: dir }), {
      exists: true, path: dir, directory: dir, kind: 'directory', realPath: null, decision: 'direct', reason: 'directory',
    });
    assert.deepEqual(await captureTarget({ path: file }), {
      exists: true, path: file, directory: dir, kind: 'file', realPath: realpathSync.native(file), decision: 'direct', reason: 'known-inert',
    });
    const missing = join(dir, 'missing');
    assert.deepEqual(await captureTarget({ path: missing }), { exists: false, path: missing, code: 'ENOENT' });
    await assert.rejects(captureTarget({ path: '../relative' }), /绝对路径/);
  } finally { await unlink(file); await rmdir(dir); }
});

test('captureTarget returns structured snapshot for real file, directory and missing paths', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-'));
  const file = join(dir, 'probe.md');
  try {
    await writeFile(file, 'fixture');

    const fileResult = await captureTarget({ path: file });
    assert.equal(fileResult.exists, true);
    assert.equal(fileResult.path, file);
    assert.equal(fileResult.directory, dir);
    assert.equal(fileResult.kind, 'file');
    assert.equal(fileResult.decision, 'direct');
    assert.equal(fileResult.reason, 'known-inert');

    const dirResult = await captureTarget({ path: dir });
    assert.equal(dirResult.exists, true);
    assert.equal(dirResult.path, dir);
    assert.equal(dirResult.directory, dir);
    assert.equal(dirResult.kind, 'directory');
    assert.equal(dirResult.realPath, null);
    assert.equal(dirResult.decision, 'direct');

    const missing = join(dir, 'missing.txt');
    const missingResult = await captureTarget({ path: missing });
    assert.deepEqual(missingResult, { exists: false, path: missing, code: 'ENOENT' });
  } finally { await unlink(file); await rmdir(dir); }
});

test('captureTarget rejects invalid drive paths', { skip: WINDOWS_ONLY }, async () => {
  await assert.rejects(captureTarget({ path: 'C:relative' }), /绝对路径/);
  await assert.rejects(captureTarget({ path: 'relative' }), /绝对路径/);
});

test('captureTarget rejects components Windows would silently strip', { skip: WINDOWS_ONLY }, async () => {
  // `stat('C:\\work\\setup.exe.')` would hit setup.exe, so the server refuses the
  // link before it can bypass the executable confirmation.
  for (const path of [
    'C:\\work\\setup.exe.',
    'C:\\work\\foo .cmd.\\note.txt',
    'C:\\work\\dir.\\a.txt',
    'C:\\work\\dir \\a.txt',
  ]) {
    await assert.rejects(captureTarget({ path }), /点号或空格/, path);
  }
});

test('off Windows the server refuses every local path before touching the file system', { skip: NON_WINDOWS_ONLY }, async () => {
  // Product contract: this plugin only opens Windows paths. A drive-looking
  // path, a relative path and a path that really exists here must all be
  // refused with the same explicit message instead of being resolved.
  const dir = await mkdtemp(join(tmpdir(), 'paseo-ctrl-click-'));
  try {
    for (const path of ['C:\\Windows', 'C:relative', '../relative', dir]) {
      await assert.rejects(captureTarget({ path }), /仅支持 Windows 本地路径/, path);
    }
  } finally { await rmdir(dir); }
});
