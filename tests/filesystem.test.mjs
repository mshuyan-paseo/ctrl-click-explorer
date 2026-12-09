import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectLocalPath, probeLocalPath } from '../server/local-path.ts';

test('resolves real directories and literal filenames, and rejects missing/relative paths', async () => {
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

test('probeLocalPath returns structured result for real file, directory and missing paths', async () => {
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

test('probeLocalPath rejects invalid drive paths', async () => {
  await assert.rejects(probeLocalPath({ path: 'C:relative' }), /绝对路径/);
  await assert.rejects(probeLocalPath({ path: 'relative' }), /绝对路径/);
});
