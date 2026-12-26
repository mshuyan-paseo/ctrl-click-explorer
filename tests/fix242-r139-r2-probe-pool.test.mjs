/**
 * R139 r2 (review 242-CCE-r139-rev):
 *  - Y-01: a timeout cascade must never let starting/idle helper processes
 *    bypass maxConcurrency or leave never-used warm workers behind.
 *  - S-02: plugin unload cleanup must explicitly dispose the default probe pool,
 *    not only rely on the process-exit hook.
 *
 * The N=16 test uses the production defaults (4 workers / 2000ms deadline /
 * 5000ms idle TTL) plus a small instrumented helper that records its PID at
 * process start and never answers stat requests.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("R139 r2 Y-01: N=16 simultaneous hanging paths under production defaults never amplify helpers beyond maxConcurrency=4 and leave no warm residue", async () => {
  const dir = mkdtempSync(join(tmpdir(), "r139-r2-pool-"));
  const eventDir = join(dir, "helper-events");
  mkdirSync(eventDir);
  const hangingInstrumentedHelper = `
    const fs = require("node:fs");
    const path = require("node:path");
    const eventDir = ${JSON.stringify(eventDir)};
    fs.writeFileSync(path.join(eventDir, String(process.pid)), "spawn");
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
  let derivedPids = [];
  try {
    const started = Date.now();
    const calls = Array.from({ length: 16 }, (_, index) => probe.stat(`C:\\work\\r139-r2-hung-${String(index).padStart(2, "0")}`));
    const settled = await Promise.allSettled(calls);
    const elapsedMs = Date.now() - started;
    for (const [index, entry] of settled.entries()) {
      assert.equal(entry.status, "rejected", `hung path #${index} must reject with a timeout`);
      assert.equal(entry.reason?.code, FS_PROBE_TIMEOUT_CODE, `hung path #${index} carries the controlled timeout code: ${entry.reason?.message}`);
      assert.match(entry.reason.message, /超时/);
    }
    // Review reproduction waited 1.2s and still saw 12 warm idle helpers. Wait
    // the same interval so every late-starting helper has written its per-PID
    // marker, then inspect the markers, pool bookkeeping, and the OS.
    await delay(1_200);
    const events = readdirSync(eventDir);
    const derivedPidsFinal = events.filter((name) => /^\d+$/.test(name)).map(Number);
    derivedPids = derivedPidsFinal;
    const requestEvents = events.filter((name) => name.startsWith("request-"));
    assert.ok(derivedPids.every((pid) => Number.isInteger(pid) && pid > 0), `every derived helper has a valid pid: ${events.join(" | ")}`);
    const trackedAfterIdleWait = probe.getWorkerPids();
    const aliveAfterIdleWait = derivedPids.filter(isAlive);
    const diagnostics = `derivedPids=${derivedPids.length} [${derivedPids.join(",")}], requestEvents=${requestEvents.length}, trackedAfter1200ms=${trackedAfterIdleWait.length} [${trackedAfterIdleWait.join(",")}], aliveAfter1200ms=${aliveAfterIdleWait.length} [${aliveAfterIdleWait.join(",")}], elapsedMs=${elapsedMs}, maxConcurrency=4`;
    assert.ok(
      derivedPids.length <= 4 && trackedAfterIdleWait.length <= 4 && aliveAfterIdleWait.length <= 4,
      `Y-01 helper amplification/residual leak: ${diagnostics}`,
    );
    assert.equal(derivedPids.length, 4, `the four initial helpers are the only derivations: ${diagnostics}`);
    assert.equal(requestEvents.length, 4, `only the four bound workers received requests; queued tasks expired without dispatch: ${diagnostics}`);
    assert.deepEqual(trackedAfterIdleWait, [], `no never-used warm helper remains tracked after the cascade: ${diagnostics}`);
    assert.deepEqual(aliveAfterIdleWait, [], `all four timed-out helpers were terminated: ${diagnostics}`);
    const snapshot = probe.getPoolSnapshot?.();
    if (snapshot) {
      assert.equal(snapshot.startingWorkers + snapshot.busyWorkers + snapshot.idleWorkers, snapshot.totalWorkers);
      assert.ok(snapshot.totalWorkers <= snapshot.maxConcurrency);
    }
  } finally {
    probe.dispose();
    for (const pid of derivedPids) await waitUntilGone(pid, 2_000);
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
