/**
 * R139 r2 (review 242-CCE-r139-rev):
 *  - Y-01: a timeout cascade must never let starting/idle helper processes
 *    bypass maxConcurrency or leave never-used warm workers behind.
 *  - S-02: plugin unload cleanup must explicitly dispose the default probe pool,
 *    not only rely on the process-exit hook.
 *
 * R139 r3 (review S-03): under the real production clock a slow synchronous
 * spawn on a loaded Windows host can stagger enqueue deadlines. A legitimate
 * second wave (e.g. one replacement helper) is bounded and still satisfies the
 * pool ceiling; it is NOT a reason to assert a fragile exact PID count of 4.
 * The N=16 regression therefore samples pool snapshots continuously, asserts
 * the high-water peak <= maxConcurrency=4, bounds cumulative spawns well below
 * N, and uses parent-observed exit events plus pool tracking (not bare
 * process.kill(pid, 0), which is vulnerable to Windows PID reuse) to prove no
 * live/warm helper remains.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import contribute from "../index.server.ts";
import { BoundedFsProbe, FS_PROBE_TIMEOUT_CODE, getDefaultFsProbe } from "../server/fs-probe.ts";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function waitUntilGone(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) return true;
    await delay(20);
  }
  return !isAlive(pid);
}

test("R139 r3 S-03: N=16 simultaneous hanging paths under production defaults keep peak concurrency <=4, bound cumulative helper spawns far below N, and leave no live/warm residue", async () => {
  const dir = mkdtempSync(join(tmpdir(), "r139-r3-s03-pool-"));
  const eventDir = join(dir, "helper-events");
  mkdirSync(eventDir);
  const hangingInstrumentedHelper = `
    const fs = require("node:fs");
    const path = require("node:path");
    const eventDir = ${JSON.stringify(eventDir)};
    fs.writeFileSync(path.join(eventDir, "spawn-" + process.pid + "-" + process.hrtime.bigint()), String(process.pid));
    process.on("message", (message) => {
      if (!message || typeof message !== "object") return;
      fs.writeFileSync(path.join(eventDir, "request-" + process.pid + "-" + message.id), String(message.path));
      // Never answer: models a hung SMB stat/mapped-drive realpath on every path.
    });
    process.on("disconnect", () => process.exit(0));
    if (process.send) process.send({ type: "ready" });
    setInterval(() => {}, 1000);
  `;
  // Production defaults explicitly stated, not tuned down for the test.
  const probe = new BoundedFsProbe({
    maxConcurrency: 4,
    timeoutMs: 2_000,
    idleTimeoutMs: 5_000,
    workerSource: hangingInstrumentedHelper,
  });
  // Independent continuous snapshot sampling in addition to the pool's own
  // exact synchronous high-water counter (which also catches transitions that
  // happen between timer callbacks while synchronous spawn blocks the loop).
  let sampledPeak = 0;
  const sample = () => {
    const snapshot = probe.getPoolSnapshot();
    sampledPeak = Math.max(sampledPeak, snapshot.totalWorkers, snapshot.startingWorkers + snapshot.busyWorkers + snapshot.idleWorkers);
  };
  const sampler = setInterval(sample, 5);
  try {
    const started = Date.now();
    const calls = Array.from({ length: 16 }, (_, index) => probe.stat(`C:\\work\\r139-r3-hung-${String(index).padStart(2, "0")}`));
    sample();
    const settled = await Promise.allSettled(calls);
    const elapsedMs = Date.now() - started;
    sample();
    for (const [index, entry] of settled.entries()) {
      assert.equal(entry.status, "rejected", `hung path #${index} must reject with a timeout`);
      assert.equal(entry.reason?.code, FS_PROBE_TIMEOUT_CODE, `hung path #${index} carries the controlled timeout code: ${entry.reason?.message}`);
      assert.match(entry.reason.message, /超时/);
    }

    // Wait for the parent's real child-process exit events (including helpers
    // killed at timeout) to balance every spawn attempt, then retain the 1.2s
    // observation window that previously exposed the r1 warm-idle leak.
    const exitDeadline = Date.now() + 5_000;
    let snapshot = probe.getPoolSnapshot();
    while (Date.now() < exitDeadline && (snapshot.exitedHelpers < snapshot.totalSpawnedHelpers || snapshot.totalWorkers !== 0)) {
      await delay(20);
      sample();
      snapshot = probe.getPoolSnapshot();
    }
    await delay(1_200);
    sample();
    snapshot = probe.getPoolSnapshot();
    const events = readdirSync(eventDir);
    const spawnMarkers = events.filter((name) => name.startsWith("spawn-"));
    const requestMarkers = events.filter((name) => name.startsWith("request-"));
    const derivedPids = spawnMarkers.map((name) => Number(name.split("-")[1]));
    const diagnostics = `peakWorkers=${snapshot.peakWorkers}, sampledPeak=${sampledPeak}, totalSpawnedHelpers=${snapshot.totalSpawnedHelpers}, exitedHelpers=${snapshot.exitedHelpers}, spawnMarkers=${spawnMarkers.length}, requestEvents=${requestMarkers.length}, trackedAfter1200ms=${snapshot.totalWorkers} [${snapshot.workerPids.join(",")}], elapsedMs=${elapsedMs}, maxConcurrency=${snapshot.maxConcurrency}`;

    assert.equal(snapshot.maxConcurrency, 4, "production default ceiling is exercised unchanged");
    assert.equal(snapshot.startingWorkers + snapshot.busyWorkers + snapshot.idleWorkers, snapshot.totalWorkers, `snapshot phases must sum to tracked total: ${diagnostics}`);
    assert.equal(snapshot.peakWorkers, 4, `the N=16 burst reaches the full bounded pool without exceeding it: ${diagnostics}`);
    assert.ok(snapshot.peakWorkers <= snapshot.maxConcurrency && sampledPeak <= snapshot.maxConcurrency && snapshot.totalWorkers <= snapshot.maxConcurrency, `pool concurrency exceeded maxConcurrency=4: ${diagnostics}`);
    assert.ok(snapshot.totalSpawnedHelpers >= 4 && snapshot.totalSpawnedHelpers <= snapshot.maxConcurrency * 2, `cumulative spawns must stay bounded well below N=16 (one bounded replacement wave at most): ${diagnostics}`);
    assert.ok(snapshot.totalSpawnedHelpers < 16, `no timeout-cascade amplification to N helpers: ${diagnostics}`);
    assert.equal(snapshot.exitedHelpers, snapshot.totalSpawnedHelpers, `every spawned helper must have a real parent-observed exit event: ${diagnostics}`);
    assert.equal(snapshot.totalWorkers, 0, `no helper remains tracked as starting/busy/idle after timeouts: ${diagnostics}`);
    assert.deepEqual(snapshot.workerPids, [], `snapshot exposes no warm helper PID: ${diagnostics}`);
    assert.deepEqual(probe.getWorkerPids(), [], `pool API exposes no warm helper PID: ${diagnostics}`);
    assert.ok(derivedPids.every((pid) => Number.isInteger(pid) && pid > 0), `instrumented markers carry valid PIDs: ${events.join(" | ")}`);
    assert.ok(spawnMarkers.length <= snapshot.totalSpawnedHelpers, `helper startup markers cannot exceed parent-observed spawn attempts: ${diagnostics}`);
    assert.ok(requestMarkers.length <= snapshot.totalSpawnedHelpers, `dispatched requests cannot exceed spawned helpers: ${diagnostics}`);
  } finally {
    clearInterval(sampler);
    probe.dispose();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("R139 r2 S-02: plugin server unload cleanup explicitly disposes the default fs probe pool and terminates warm helpers", async () => {
  const server = {
    handle() {},
    registerSettings() { return { read: async () => ({ status: "ready", values: { mappings: [] } }), subscribe: () => () => {} }; },
  };
  const cleanup = contribute(server);
  assert.equal(typeof cleanup, "function", "server contribution returns an unload cleanup");
  const probe = getDefaultFsProbe();
  try {
    // One real stat warms exactly one production helper, which stays idle in
    // the pool until either its TTL or an explicit dispose kills it.
    const info = await probe.stat(process.execPath);
    assert.equal(info.isFile(), true, `real stat of process.execPath succeeded: ${process.execPath}`);
    const warmPids = probe.getWorkerPids();
    assert.equal(warmPids.length, 1, `one warm helper tracked before unload: ${warmPids.join(",")}`);
    assert.ok(isAlive(warmPids[0]), `warm helper is a live OS process before unload: ${warmPids[0]}`);

    cleanup();

    assert.equal(typeof probe.isDisposed === "function" && probe.isDisposed(), true, "plugin cleanup explicitly disposed the default probe pool");
    assert.deepEqual(probe.getWorkerPids(), [], "disposed pool tracks zero helpers");
    for (const pid of warmPids) {
      assert.ok(await waitUntilGone(pid, 2_000), `plugin unload cleanup must terminate warm helper pid ${pid}, not wait for process exit`);
    }
    const fresh = getDefaultFsProbe();
    assert.notEqual(fresh, probe, "a later getDefaultFsProbe after unload creates a fresh pool instead of returning the disposed instance");
    assert.equal(fresh.isDisposed(), false);
  } finally {
    cleanup();
    probe.dispose();
    getDefaultFsProbe().dispose();
  }
});
