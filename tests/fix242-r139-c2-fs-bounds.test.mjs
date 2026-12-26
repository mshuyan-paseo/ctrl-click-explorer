/**
 * R139 / C2: server-side stat/realpath bounds.
 *
 * Deterministic pressure tests for the bounded probe scheduler: a hanging stat
 * or realpath must reject with a controlled timeout, same-path callers share one
 * in-flight operation, concurrency is capped, and timed-out slots recover so a
 * healthy local path is still answered. Existing real-filesystem suites exercise
 * the production helper-process transport itself.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { captureTarget } from "../server/local-path.ts";
import { openLocalPathWithDeps } from "../server/open-path.ts";

const DIRECTORY_INFO = { isDirectory: () => true, isFile: () => false };
const FILE_INFO = { isDirectory: () => false, isFile: () => true };
const TIMEOUT_CODE = "FS_PROBE_TIMEOUT";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tick = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function assertControlledTimeout(error) {
  assert.equal(error?.code, TIMEOUT_CODE, `controlled timeout code expected, got ${error?.code}: ${error?.message}`);
  assert.match(error.message, /超时/, "timeout message is explicit");
  assert.match(error.message, /stat|realpath/, "timeout message names the filesystem operation");
  return true;
}

test("R139 C2: hanging stat fails fast with a controlled timeout error instead of waiting forever", async () => {
  let calls = 0;
  const deps = {
    stat: () => { calls += 1; return new Promise(() => {}); },
    timeoutMs: 25,
    maxConcurrency: 2,
  };
  const started = Date.now();
  await assert.rejects(captureTarget({ path: "C:\\work\\r139-hang-timeout" }, deps), (error) => {
    assertControlledTimeout(error);
    assert.match(error.message, /stat/);
    assert.match(error.message, /25/);
    return true;
  });
  assert.equal(calls, 1, "one bounded stat attempt, no retry storm");
  assert.ok(Date.now() - started < 1000, "caller fails fast, it does not hang with the underlying operation");
});

test("R139 C2: concurrent captureTarget calls for the same normalized path share one in-flight stat (singleflight)", async () => {
  let calls = 0;
  const gate = deferred();
  const deps = {
    timeoutMs: 500,
    maxConcurrency: 4,
    stat: () => { calls += 1; return gate.promise; },
  };
  const first = captureTarget({ path: "C:\\work\\r139-dedupe" }, deps);
  const second = captureTarget({ path: "C:/work/r139-dedupe" }, deps);
  await tick();
  assert.equal(calls, 1, "same normalized path in flight is deduplicated");
  gate.resolve(DIRECTORY_INFO);
  const [a, b] = await Promise.all([first, second]);
  for (const result of [a, b]) {
    assert.deepEqual(result, {
      exists: true,
      path: "C:\\work\\r139-dedupe",
      directory: "C:\\work\\r139-dedupe",
      kind: "directory",
      realPath: null,
      decision: "direct",
      reason: "directory",
    });
  }
  assert.equal(calls, 1, "the singleflight follower never starts a second stat");
  await captureTarget({ path: "C:\\work\\r139-dedupe" }, deps);
  assert.equal(calls, 2, "deduplication is in-flight only; a later click resolves freshly");
});

test("R139 C2: stat concurrency never exceeds the configured bound under a burst of unique paths", async () => {
  let active = 0;
  let maxActive = 0;
  let calls = 0;
  let released = 0;
  const releases = [];
  const deps = {
    timeoutMs: 1000,
    maxConcurrency: 2,
    stat: (path) => {
      calls += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      return new Promise((resolve) => {
        releases.push(() => { active -= 1; released += 1; resolve(DIRECTORY_INFO); });
      });
    },
  };
  const paths = Array.from({ length: 6 }, (_, index) => `C:\\work\\r139-burst-${index}`);
  const all = paths.map((path) => captureTarget({ path }, deps));
  await tick();
  assert.equal(calls, 2, "only maxConcurrency=2 operations start initially");
  assert.equal(maxActive, 2, "at most two stat operations are active");
  while (released < paths.length) {
    await tick();
    const batch = releases.splice(0);
    assert.ok(batch.length > 0, `burst must keep making progress (released=${released}, calls=${calls})`);
    for (const release of batch) release();
  }
  const results = await Promise.all(all);
  assert.equal(results.length, paths.length);
  assert.ok(results.every((result) => result.exists === true && result.kind === "directory"), "all queued paths eventually resolved");
  assert.equal(calls, paths.length, "every unique path ran exactly once");
  assert.equal(maxActive, 2, "the concurrency ceiling held for the whole burst");
});

test("R139 C2: saturated hanging stat calls time out, free their slots, and do not starve a healthy local path", async () => {
  const startedPaths = [];
  const deps = {
    // R139 r2: every queued task keeps its own enqueue-time deadline. Give the
    // healthy request a generous slice of its own budget after the earlier
    // hung tasks expire, so the assertion is about slot recovery rather than a
    // 5ms timer race under a loaded full-suite run.
    timeoutMs: 800,
    maxConcurrency: 2,
    stat: (path) => {
      startedPaths.push(path);
      if (path.includes("r139-stuck")) return new Promise(() => {});
      return Promise.resolve(DIRECTORY_INFO);
    },
  };
  const stuckPaths = Array.from({ length: 6 }, (_, index) => `C:\\work\\r139-stuck-${index}`);
  const stuck = stuckPaths.map((path) => captureTarget({ path }, deps));
  await delay(300);
  const healthyStartedAt = Date.now();
  const healthy = captureTarget({ path: "C:\\work\\r139-healthy-local" }, deps);
  const settled = await Promise.allSettled(stuck);
  for (const [index, entry] of settled.entries()) {
    assert.equal(entry.status, "rejected", `stuck #${index} must time out, not resolve`);
    assertControlledTimeout(entry.reason);
  }
  const healthyResult = await healthy;
  assert.equal(healthyResult.exists, true, "healthy local path succeeds after hung work timed out");
  assert.equal(healthyResult.path, "C:\\work\\r139-healthy-local");
  assert.equal(healthyResult.kind, "directory");
  assert.ok(Date.now() - healthyStartedAt < 1000, "healthy path waits at most one bounded timeout, not indefinitely");
  assert.ok(startedPaths.includes("C:\\work\\r139-healthy-local"), "healthy path actually ran");
  assert.ok(startedPaths.length >= 2, "pressure actually reached the stat operation");
});

test("R139 C2: a hanging realpath times out with a controlled error instead of silently degrading to null", async () => {
  const dir = await mkdtemp(join(tmpdir(), "r139-fs-bounds-"));
  const file = join(dir, "note.txt");
  try {
    await writeFile(file, "fixture");
    let realpathLate = false;
    const deps = {
      stat: async () => FILE_INFO,
      realpathNative: () => new Promise((resolve) => {
        setTimeout(() => { realpathLate = true; resolve(file); }, 120);
      }),
      timeoutMs: 35,
      maxConcurrency: 2,
    };
    await assert.rejects(captureTarget({ path: file }, deps), (error) => {
      assertControlledTimeout(error);
      assert.match(error.message, /realpath/);
      return true;
    });
    assert.equal(realpathLate, false, "the caller stopped waiting at the bound; late realpath settlement is ignored");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("R139 C2: ordinary non-timeout realpath failures still fail closed to confirmation", async () => {
  const deps = {
    stat: async () => FILE_INFO,
    realpathNative: async () => { throw Object.assign(new Error("realpath denied"), { code: "EACCES" }); },
    timeoutMs: 200,
    maxConcurrency: 2,
  };
  const result = await captureTarget({ path: "C:\\work\\r139-unresolved.txt" }, deps);
  assert.equal(result.exists, true);
  assert.equal(result.kind, "file");
  assert.equal(result.realPath, null);
  assert.equal(result.decision, "confirm");
  assert.equal(result.reason, "canonical-unresolved");
});

test("R139 C2: openLocalPathWithDeps propagates the stat timeout and never launches", async () => {
  let launches = 0;
  let statCalls = 0;
  const deps = {
    stat: () => { statCalls += 1; return new Promise(() => {}); },
    timeoutMs: 25,
    maxConcurrency: 1,
    launch: async () => { launches += 1; },
  };
  await assert.rejects(openLocalPathWithDeps({ path: "C:\\work\\r139-open-hang.txt" }, deps), (error) => {
    assertControlledTimeout(error);
    return true;
  });
  assert.equal(statCalls, 1);
  assert.equal(launches, 0, "a timed-out resolution must never reach the launcher");
});
