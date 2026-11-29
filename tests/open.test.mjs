import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openLocalPathWithDeps } from '../server/open-path.ts';

test('launches existing files and directories through the shell', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-open-'));
  const file = join(dir, 'a b.txt');
  const launched = [];
  const deps = { launch: async (path, kind) => { launched.push(`${kind}:${path}`); } };
  try {
    await writeFile(file, 'fixture');
    assert.deepEqual(await openLocalPathWithDeps({ path: file }, deps), { path: file, kind: 'file' });
    assert.deepEqual(await openLocalPathWithDeps({ path: dir }, deps), { path: dir, kind: 'directory' });
    assert.deepEqual(launched, [`file:${file}`, `directory:${dir}`]);
  } finally { await unlink(file); await rmdir(dir); }
});

test('missing and relative paths never reach the shell', async () => {
  const launched = [];
  const deps = { launch: async path => { launched.push(path); } };
  await assert.rejects(openLocalPathWithDeps({ path: 'E:\\no\\such\\file.txt' }, deps), /不存在/);
  await assert.rejects(openLocalPathWithDeps({ path: '../relative' }, deps), /绝对路径/);
  assert.deepEqual(launched, []);
});

test('a shell failure is reported back to the chat', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-open-'));
  const file = join(dir, 'a.txt');
  try {
    await writeFile(file, 'fixture');
    await assert.rejects(
      openLocalPathWithDeps({ path: file }, { launch: async () => { throw new Error('系统未能打开该文件'); } }),
      /系统未能打开该文件/,
    );
  } finally { await unlink(file); await rmdir(dir); }
});
