import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/release.mjs', import.meta.url));
const json = (value) => JSON.stringify(value, null, 2) + '\n';

function fixture(t, options = {}) {
  const temp = realpathSync(tmpdir());
  const cwd = realpathSync(mkdtempSync(join(temp, 'paseo-release-test-')));
  t.after(() => {
    assert.equal(dirname(realpathSync(cwd)), temp);
    assert.match(basename(cwd), /^paseo-release-test-/);
    rmSync(cwd, { recursive: true });
  });
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(cwd, '.git', 'empty-global') };
  const git = (...args) => {
    const p = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr || p.error?.message);
    return p.stdout.trim();
  };
  const write = (file, value) => writeFileSync(join(cwd, file), json(value));
  const read = (file) => JSON.parse(readFileSync(join(cwd, file), 'utf8'));
  git('init', '-q', '-b', 'dev');
  git('config', 'user.name', 'Release Test');
  git('config', 'user.email', 'release-test@example.invalid');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.hooksPath', join(cwd, '.git', 'hooks'));
  write('package.json', {
    name: 'test-plugin',
    ...(options.noVersion ? {} : { version: '0.2.3' }),
    ...(options.scripts ? { scripts: options.scripts } : {}),
  });
  if (!options.noLock) {
    write('package-lock.json', {
      name: 'test-plugin', version: '0.2.3', lockfileVersion: 3,
      packages: { '': { name: 'test-plugin', version: '0.2.3' }, 'node_modules/example': { version: '8.0.0' } },
    });
  }
  write('paseo-plugin.json', {
    id: 'test-plugin',
    description: options.description ?? 'v0.1.0 · v0.2.3 · Root description',
    translations: {
      'zh-CN': { name: '示例', description: 'v0.2.3 · 中文描述' },
      fr: { name: 'Exemple' },
    },
  });
  // C1 (dispatch 65-E): release.mjs promotes the version-history "Unreleased" heading and
  // refuses to release without a history file (CHANGELOG.md or OVERVIEW.md). The fixture
  // must carry the same single version-history source as a real plugin repo; without it
  // every release path aborts at prepareHistoryEdit before the gates under test ever run.
  writeFileSync(join(cwd, 'OVERVIEW.md'), [
    '# test-plugin',
    '',
    '## Unreleased',
    '',
    '- fixture pending change',
    '',
    '## v0.2.3',
    '',
    '- fixture baseline',
    '',
  ].join('\n'));
  git('add', '.');
  git('commit', '-qm', 'Initial fixture');
  const before = git('rev-parse', 'HEAD');
  const run = (argument, extraEnv = {}) => spawnSync(process.execPath, [script, argument], { cwd, env: { ...env, ...extraEnv }, encoding: 'utf8' });
  const unchanged = (tags = '') => {
    assert.equal(git('rev-parse', 'HEAD'), before);
    assert.equal(git('tag', '--list'), tags);
    assert.equal(git('status', '--porcelain'), '');
  };
  return { cwd, git, read, run, unchanged };
}

test('releases metadata and an annotated tag, and repeating an explicit version is a no-op', (t) => {
  const { git, read, run } = fixture(t);
  const first = run('v0.2.4');
  assert.equal(first.status, 0, first.stderr);
  const commit = git('rev-parse', 'HEAD');
  assert.equal(git('cat-file', '-t', 'v0.2.4'), 'tag');
  assert.equal(git('rev-parse', 'v0.2.4^{}'), commit);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(read('package.json').version, '0.2.4');
  const lock = read('package-lock.json');
  assert.equal(lock.version, '0.2.4');
  assert.equal(lock.packages[''].version, '0.2.4');
  assert.equal(lock.packages['node_modules/example'].version, '8.0.0');
  const manifest = read('paseo-plugin.json');
  assert.equal(manifest.description, 'v0.2.4 · Root description');
  assert.deepEqual(manifest.translations, {
    'zh-CN': { name: '示例', description: 'v0.2.4 · 中文描述' },
    fr: { name: 'Exemple' },
  });
  const tag = git('rev-parse', 'v0.2.4');
  const again = run('0.2.4');
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /already released/);
  assert.equal(git('rev-parse', 'HEAD'), commit);
  assert.equal(git('rev-parse', 'v0.2.4'), tag);
});

test('relative versions reset the appropriate components', (t) => {
  const { cwd, read, run, git } = fixture(t);
  for (const [bump, expected] of [['patch', '0.2.4'], ['minor', '0.3.0'], ['major', '1.0.0']]) {
    const result = run(bump);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read('package.json').version, expected);
    // C1: a release consumes the Unreleased heading; the next development cycle
    // re-opens it before the next release (mirrors the real repo workflow).
    if (bump !== 'major') {
      const overview = join(cwd, 'OVERVIEW.md');
      writeFileSync(overview, readFileSync(overview, 'utf8').replace(/^## v\d+\.\d+\.\d+[^\n]*$/m, (m) => '## Unreleased\n\n- next cycle\n\n' + m));
      git('add', 'OVERVIEW.md');
      git('commit', '-qm', 'open next unreleased cycle');
    }
  }
});

test('adds a missing version without creating a lockfile', (t) => {
  const { git, read, run } = fixture(t, { noVersion: true, noLock: true });
  const result = run('patch');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read('package.json').version, '0.0.1');
  assert.doesNotMatch(git('ls-tree', '--name-only', 'HEAD'), /package-lock/);
});

test('rejects an invalid version and an unrelated pre-existing tag before making changes', (t) => {
  const { git, run, unchanged } = fixture(t);
  assert.match(run('00.2.4').stderr, /version/i);
  unchanged();
  git('tag', 'v0.2.4');
  assert.match(run('0.2.4').stderr, /tag.*exists/i);
  unchanged('v0.2.4');
});

test('refuses a wrong branch, dirty tree, or missing description', (t) => {
  const { cwd, git, run, unchanged } = fixture(t, { description: '' });
  git('switch', '-qc', 'main');
  assert.match(run('patch').stderr, /\bdev\b/);
  unchanged();
  git('switch', '-q', 'dev');
  const userFile = join(cwd, 'user-notes.txt');
  writeFileSync(userFile, 'keep me');
  assert.match(run('patch').stderr, /clean/i);
  assert.equal(readFileSync(userFile, 'utf8'), 'keep me');
  git('add', 'user-notes.txt');
  git('commit', '-qm', 'User notes');
  const head = git('rev-parse', 'HEAD');
  assert.match(run('patch').stderr, /description/i);
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('tag', '--list'), '');
  assert.equal(git('status', '--porcelain'), '');
});

test('rolls back metadata and leaves both refs unchanged if Git rejects publishing refs', (t) => {
  const { cwd, read, run, unchanged } = fixture(t);
  const hookDir = join(cwd, '.git', 'hooks');
  mkdirSync(hookDir, { recursive: true });
  const hook = join(hookDir, 'reference-transaction');
  writeFileSync(hook, '#!/bin/sh\n[ "$1" != prepared ]\n');
  chmodSync(hook, 0o755);
  const result = run('patch');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /reference-transaction hook|ref updates aborted by hook/i);
  unchanged();
  assert.equal(read('package.json').version, '0.2.3');
  assert.equal(read('package-lock.json').packages[''].version, '0.2.3');
});

// COMMON-R6 §4.1: the release gate runs `npm run build:check` (canonical import-boundary +
// UI-contract gates); a failing check must abort the release before any ref or metadata moves.
test('blocks release when build:check fails and leaves worktree, HEAD and tags untouched', (t) => {
  const { read, run, unchanged } = fixture(t, {
    scripts: { 'build:check': 'node -e "process.exit(1)"' },
  });
  const result = run('patch');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /build:check failed/);
  unchanged();
  assert.equal(read('package.json').version, '0.2.3');
});

test('completes release when the build:check script passes', (t) => {
  const { read, run, git } = fixture(t, {
    scripts: { 'build:check': 'node -e "process.exit(0)"' },
  });
  const result = run('patch');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read('package.json').version, '0.2.4');
  assert.equal(git('tag', '--list'), 'v0.2.4');
});

test('runs typecheck, build:check and test in order before creating refs', (t) => {
  const gate = (label) => `node -e "require('fs').appendFileSync(process.env.GATE_LOG,'${label}\\n')"`;
  const { read, run, git } = fixture(t, {
    scripts: { typecheck: gate('typecheck'), 'build:check': gate('build'), test: gate('test') },
  });
  const gateLog = join(realpathSync(tmpdir()), `paseo-release-gate-${Math.random().toString(36).slice(2)}.log`);
  try {
    const result = run('patch', { GATE_LOG: gateLog });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(gateLog, 'utf8'), 'typecheck\nbuild\ntest\n');
    assert.equal(read('package.json').version, '0.2.4');
    assert.equal(git('tag', '--list'), 'v0.2.4');
  } finally {
    rmSync(gateLog, { force: true });
  }
});

test('blocks release when the test suite fails and leaves everything untouched', (t) => {
  const { read, run, unchanged } = fixture(t, {
    scripts: { test: 'node -e "process.exit(1)"' },
  });
  const result = run('patch');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /test failed/);
  unchanged();
  assert.equal(read('package.json').version, '0.2.3');
});

test('an existing tag is rejected before any workspace gate runs', (t) => {
  const { git, run, unchanged } = fixture(t, {
    scripts: { 'build:check': 'node -e "require(\'fs\').writeFileSync(process.env.GATE_LOG,\'1\')"' },
  });
  const gateLog = join(realpathSync(tmpdir()), `paseo-release-gate-${Math.random().toString(36).slice(2)}.log`);
  try {
    git('tag', 'v0.2.4');
    const result = run('0.2.4', { GATE_LOG: gateLog });
    assert.match(result.stderr, /tag.*exists/i);
    unchanged('v0.2.4');
    assert.equal(existsSync(gateLog), false, 'the tag check returns before the gates');
  } finally {
    rmSync(gateLog, { force: true });
  }
});

test('re-running an already released version does not run the gates again', (t) => {
  const { run } = fixture(t, {
    scripts: { 'build:check': 'node -e "require(\'fs\').appendFileSync(process.env.GATE_LOG,\'gate\\n\')"' },
  });
  const gateLog = join(realpathSync(tmpdir()), `paseo-release-gate-${Math.random().toString(36).slice(2)}.log`);
  try {
    const first = run('patch', { GATE_LOG: gateLog });
    assert.equal(first.status, 0, first.stderr);
    rmSync(gateLog, { force: true });
    const again = run('0.2.4', { GATE_LOG: gateLog });
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /already released/);
    assert.equal(existsSync(gateLog), false, 'the idempotent no-op returns before the gates');
  } finally {
    rmSync(gateLog, { force: true });
  }
});
