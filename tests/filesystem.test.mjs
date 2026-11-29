import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectLocalPath } from '../server/local-path.ts';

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
