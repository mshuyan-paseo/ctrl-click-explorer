/**
 * R139 r3 / S-04 deterministic mutation-kill regressions for the fs-probe pool.
 *
 * M1: pump() must eagerly expire queued tasks whose own deadline has passed,
 *     even when all worker slots are busy and no timer callback has run yet.
 *     Deterministic fake Date/timers freeze the expiry instant: removing the
 *     queue-prune step leaves the stale promises pending instead of rejecting
 *     them with FS_PROBE_TIMEOUT.
 *
 * M2: a helper whose cold start exceeds the task deadline must be killed while
 *     it is still in phase "starting"; the task rejects at the deadline and the
 *     parent later observes the child's real exit event. Removing the
 *     starting-worker kill leaves a tracked/live process behind and fails fast.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BoundedFsProbe, FS_PROBE_TIMEOUT_CODE } from "../server/fs-probe.ts";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const DIRECTORY_INFO = { isDirectory: () => true, isFile: () => false };

test("R139 r3 S-04 M1: pump eagerly expires staggered near-deadline queued tasks while all worker slots are busy", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const started = [];
  const outcomes = new Map();
  const probe = new BoundedFsProbe({
    maxConcurrency: 1,
    timeoutMs: 1_000,
    operations: {
      stat: (path) => {
        started.push(path);
        if (path.endsWith("r3-m1-active")) return new Promise(() => {}); // occupies the only slot
        return Promise.resolve(DIRECTORY_INFO);
      },
    },
  });
  const watch = (name, promise) => promise.then(
    () => outcomes.set(name, "resolved"),
    (error) => outcomes.set(name, error.code),
  );
  const waiters = [];
  try {
    const active = probe.stat("C:\\work\\r3-m1-active");
    waiters.push(watch("active", active));
    t.mock.timers.tick(100); // Date: t0+100, no deadline reaches 1000 yet
    const staleEarly = probe.stat("C:\\work\\r3-m1-stale-early"); // deadline t0+1100
    waiters.push(watch("stale-early", staleEarly));
    t.mock.timers.tick(150); // Date: t0+250
    const staleLate = probe.stat("C:\\work\\r3-m1-stale-late"); // deadline t0+1250
    waiters.push(watch("stale-late", staleLate));
    await Promise.resolve();
    assert.deepEqual(outcomes.get("stale-early"), undefined, "staggered queue entries are still live before their deadlines");
    assert.deepEqual(outcomes.get("stale-late"), undefined, "later staggered queue entry is still live before its deadline");

    // Advance Date/clock WITHOUT firing any timers: both stale tasks are now
    // past their own deadline while the active slot is still occupied.
    t.mock.timers.setTime(Date.now() + 1_000); // Date: t0+1260 > 1250 > 1100 > active deadline
    const fresh = probe.stat("C:\\work\\r3-m1-fresh"); // deadline now+1000, queued behind active
    waiters.push(watch("fresh", fresh));
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(outcomes.get("stale-early"), FS_PROBE_TIMEOUT_CODE, "pump eagerly expires the earliest staggered near-deadline queued task before timers run");
    assert.equal(outcomes.get("stale-late"), FS_PROBE_TIMEOUT_CODE, "pump eagerly expires the later staggered near-deadline queued task before timers run");
    assert.equal(outcomes.get("fresh"), undefined, "fresh task with full budget remains queued behind the occupied slot");
    assert.deepEqual(started, ["C:\\work\\r3-m1-active"], "expired queued tasks never reach the operation; the fresh task must wait for capacity");
  } finally {
    probe.dispose();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.all(waiters);
  }
});

test("R139 r3 S-04 M2: a cold start that exceeds the deadline rejects on time and the still-starting helper is killed before it can become ready", async () => {
  const dir = mkdtempSync(join(tmpdir(), "r139-r3-m2-"));
  const releaseReadyFile = join(dir, "release-ready");
  const neverReadyBeforeReleaseHelper = `
    const fs = require("node:fs");
    const releaseReadyFile = ${JSON.stringify(releaseReadyFile)};
    process.on("message", () => { /* if it ever becomes busy, hang just like a stuck share */ });
    process.on("disconnect", () => process.exit(0));
    const waitForRelease = setInterval(() => {
      if (!fs.existsSync(releaseReadyFile)) return;
      clearInterval(waitForRelease);
      if (process.send) process.send({ type: "ready" });
    }, 10);
  `;
  const timeoutMs = 500;
  const probe = new BoundedFsProbe({
    maxConcurrency: 1,
    timeoutMs,
    idleTimeoutMs: 5_000,
    workerSource: neverReadyBeforeReleaseHelper,
  });
  try {
    const call = probe.stat("C:\\work\\r3-m2-cold-start-exceeds-deadline");
    const observed = call.then(
      () => ({ kind: "resolved" }),
      (error) => ({ kind: "rejected", error }),
    );
    const sentinel = delay(timeoutMs + 1_500).then(() => ({ kind: "missing-deadline-rejection" }));
    const outcome = await Promise.race([observed, sentinel]);
    assert.equal(outcome.kind, "rejected", `a helper that is still cold-starting past its deadline must not let the call hang or succeed: ${JSON.stringify(outcome.kind)}`);
    assert.equal(outcome.error?.code, FS_PROBE_TIMEOUT_CODE, `controlled timeout at the deadline: ${outcome.error?.message}`);
    assert.match(outcome.error.message, /超时/);

    const immediate = probe.getPoolSnapshot();
    assert.equal(immediate.peakWorkers, 1, `the starting helper was counted from spawn time: peak=${immediate.peakWorkers}`);
    assert.equal(immediate.totalWorkers, 0, `timeout must kill the still-starting helper immediately: total=${immediate.totalWorkers}, pids=${immediate.workerPids.join(",")}`);
    assert.deepEqual(immediate.workerPids, [], "no starting helper PID remains tracked after the deadline");
    assert.deepEqual(probe.getWorkerPids(), [], "pool API reports no starting helper after the deadline");
    assert.equal((immediate.startingWorkers || 0), 0, "no helper remains in phase starting");

    const exitDeadline = Date.now() + 3_000;
    let final = probe.getPoolSnapshot();
    while (Date.now() < exitDeadline && (final.totalSpawnedHelpers < 1 || final.exitedHelpers < final.totalSpawnedHelpers || final.totalWorkers !== 0)) {
      await delay(20);
      final = probe.getPoolSnapshot();
    }
    assert.equal(final.totalSpawnedHelpers, 1, `exactly one helper was spawned for the cold-start attempt: ${JSON.stringify(final)}`);
    assert.equal(final.exitedHelpers, 1, `the parent observed a real exit event for the killed starting helper: ${JSON.stringify(final)}`);
    assert.equal(final.totalWorkers, 0, "no warm helper can be released from the late ready path");
    assert.deepEqual(final.workerPids, [], "no warm helper PID after the deadline kill");
  } finally {
    // Release any mutant/orphan that survived the timeout, then tear down.
    try { writeFileSync(releaseReadyFile, "release"); } catch { /* temp dir may already be gone */ }
    await delay(40);
    probe.dispose();
    await delay(40);
    rmSync(dir, { recursive: true, force: true });
  }
});
