// Unified release self-test entry (A5-L2). The release gate's behavioural suite
// lives in tests/release.test.mjs; this wrapper runs it through node --test and
// forwards the exit code so `node scripts/release-selftest.mjs` is the single
// command every plugin repo shares. Fixtures use the OS temp directory and are
// cleaned up by the tests themselves; nothing is left inside the repository.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const testFile = fileURLToPath(new URL('../tests/release.test.mjs', import.meta.url));
const result = spawnSync(process.execPath, ['--test', testFile], { stdio: 'inherit', windowsHide: true });
if (result.error) {
  console.error(`Release selftest failed to start: ${result.error.message}`);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}