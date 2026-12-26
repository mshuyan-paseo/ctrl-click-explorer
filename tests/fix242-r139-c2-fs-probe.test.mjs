/**
 * R139 / C2: production filesystem probes run in a terminable helper process.
 * A hung helper must be killed at the deadline; the next request must get a
 * fresh helper instead of sharing the blocked process or the parent's libuv
 * thread pool.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BoundedFsProbe, FS_PROBE_TIMEOUT_CODE } from "../server/fs-probe.ts";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function waitUntilGone(pid, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) return true;
    await delay(20);
  }
  return !isAlive(pid);
}

test("R139 C2 fs-probe: a hung helper process is terminated at timeout and the next request gets a fresh worker", async () => {
  const dir = mkdtempSync(join(tmpdir(), "r139-fs-probe-"));
  const pidFile = join(dir, "hung-worker.pid");
  const requestFile = join(dir, "last-request.txt");
  const hangingHelper = `
    const fs = require("node:fs");
    const pidFile = ${JSON.stringify(pidFile)};
    const requestFile = ${JSON.stringify(requestFile)};
    fs.writeFileSync(pidFile, String(process.pid));
    process.on("message", (message) => {
      if (!message || typeof message !== "object") return;
      fs.writeFileSync(requestFile, String(message.path));
      if (String(message.path).includes("r139-hung-worker")) {
        return; // never answer: models a disconnected SMB/mapped-drive stat
      }
      process.send({ id: message.id, ok: true, result: { isDirectory: true, isFile: false } });
    });
    process.on("disconnect", () => process.exit(0));
    if (process.send) process.send({ type: "ready" });
    setInterval(() => {}, 1000);
  `;
  // R139 r2 / S-01: this exercises the real OS helper/process kill. Keep a
  // generous cold-start margin: the previous 500ms deadline could expire while
  // a busy Windows test runner was still starting Node and delivering the first
  // IPC message, producing a flaky timeout before the request file existed.
  // 5000ms is 10x that value and well above observed cold starts.
  const probe = new BoundedFsProbe({ timeoutMs: 5_000, maxConcurrency: 1, idleTimeoutMs: 5_000, workerSource: hangingHelper });
  let lastPid = 0;
  try {
    await assert.rejects(probe.stat("C:\\work\\r139-hung-worker"), (error) => {
      assert.equal(error.code, FS_PROBE_TIMEOUT_CODE);
      assert.match(error.message, /超时/);
      return true;
    });
    assert.ok(existsSync(pidFile), "the helper received the stat request before hanging");
    assert.equal(readFileSync(requestFile, "utf8"), "C:\\work\\r139-hung-worker", "the hung request actually reached the helper process before the deadline (no cold-start race)");
    const hungPid = Number(readFileSync(pidFile, "utf8"));
    lastPid = hungPid;
    assert.ok(Number.isInteger(hungPid) && hungPid > 0, `valid helper pid recorded: ${hungPid}`);
    assert.ok(await waitUntilGone(hungPid), `timed-out helper pid ${hungPid} must be terminated, not left occupying a libuv thread`);
    assert.equal(probe.getWorkerPids().length, 0, "the pool tracks no live helper after the timeout kill");

    const healthy = await probe.stat("C:\\work\\r139-healthy");
    assert.equal(typeof healthy.isDirectory, "function");
    assert.equal(healthy.isDirectory(), true);
    assert.equal(healthy.isFile(), false);
    assert.equal(readFileSync(requestFile, "utf8"), "C:\\work\\r139-healthy", "follow-up request was served by the fresh helper");
    const freshPid = Number(readFileSync(pidFile, "utf8"));
    lastPid = freshPid;
    assert.notEqual(freshPid, hungPid, "a fresh helper process served the follow-up request");
    assert.ok(isAlive(freshPid), "fresh helper is alive while serving the probe");
  } finally {
    probe.dispose();
    await delay(100);
    try {
      if (Number.isInteger(lastPid) && lastPid > 0) assert.ok(await waitUntilGone(lastPid), `helper pid ${lastPid} exits after dispose`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
