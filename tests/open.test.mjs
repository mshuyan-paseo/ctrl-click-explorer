import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openLocalPathWithDeps } from '../server/open-path.ts';

// Opening reuses the Windows-only path resolution in server/local-path.ts,
// and these cases stat real files and folders.
const WINDOWS_ONLY = process.platform !== 'win32' && '仅 Windows：server/local-path.ts 在非 win32 平台直接拒绝本地路径';
const NON_WINDOWS_ONLY = process.platform === 'win32' && '仅非 Windows：固定“本地路径仅支持 Windows”的服务端契约';

test('launches existing files and directories through the shell without extra fields for direct types', { skip: WINDOWS_ONLY }, async () => {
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

test('missing and relative paths never reach the shell', { skip: WINDOWS_ONLY }, async () => {
  const launched = [];
  const deps = { launch: async path => { launched.push(path); } };
  await assert.rejects(openLocalPathWithDeps({ path: 'E:\\no\\such\\file.txt' }, deps), /不存在/);
  await assert.rejects(openLocalPathWithDeps({ path: '../relative' }, deps), /绝对路径/);
  assert.deepEqual(launched, []);
});

test('a shell failure is reported back to the chat', { skip: WINDOWS_ONLY }, async () => {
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

test('off Windows nothing is ever handed to the shell', { skip: NON_WINDOWS_ONLY }, async () => {
  const launched = [];
  const deps = { launch: async path => { launched.push(path); } };
  await assert.rejects(openLocalPathWithDeps({ path: 'C:\\Windows\\notepad.exe' }, deps), /仅支持 Windows 本地路径/);
  assert.deepEqual(launched, [], 'the refusal happens before any launcher runs');
});

test('a confirm target opens only when confirmedTarget matches the freshly resolved actual target', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-open-'));
  const exe = join(dir, 'setup.exe');
  const launched = [];
  const deps = { launch: async path => { launched.push(path); } };
  try {
    await writeFile(exe, 'fixture');
    await assert.rejects(openLocalPathWithDeps({ path: exe }, deps), /打开此文件需要先在界面中确认/);
    assert.deepEqual(launched, []);
    assert.deepEqual(await openLocalPathWithDeps({ path: exe, confirmedTarget: realpathSync.native(exe) }, deps), { path: exe, kind: 'file' });
    assert.deepEqual(launched, [exe]);
  } finally { await unlink(exe); await rmdir(dir); }
});

// ---- D-CCE-02: the server mirror rejects unconfirmed stemless executable dotfiles too ----

test('a stemless executable dotfile is opened only with its confirmed target', { skip: WINDOWS_ONLY }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paseo-open-'));
  const launched = [];
  const deps = { launch: async path => { launched.push(path); } };
  try {
    for (const name of ['.bat', '.ps1']) {
      const dotfile = join(dir, name);
      await writeFile(dotfile, 'fixture');
      await assert.rejects(openLocalPathWithDeps({ path: dotfile }, deps), /打开此文件需要先在界面中确认/);
      assert.deepEqual(await openLocalPathWithDeps({ path: dotfile, confirmedTarget: realpathSync.native(dotfile) }, deps), { path: dotfile, kind: 'file' });
      await unlink(dotfile);
    }
    // Inert dotfiles open directly without a confirmation witness.
    const gitignore = join(dir, '.gitignore');
    await writeFile(gitignore, 'fixture');
    assert.deepEqual(await openLocalPathWithDeps({ path: gitignore }, deps), { path: gitignore, kind: 'file' });
    await unlink(gitignore);
    assert.deepEqual(launched, [join(dir, '.bat'), join(dir, '.ps1'), gitignore]);
  } finally { await rmdir(dir, { recursive: true }); }
});
