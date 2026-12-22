/**
 * Regression for the split-pane toast bridge: every visible agent tab mounts
 * its own bridge, and closing one pane must not silence the toasts of the tabs
 * that are still mounted.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderStructure, unmountStructure } from "../../scripts/ui-structure/structure-check.ts";
import { harness, resetHarness } from "../../scripts/ui-structure/harness-state.ts";
import { createToastBridge } from "../../client/toast.tsx";

test("a closed split pane never silences the remaining toast bridge", async () => {
  resetHarness();
  const bridge = createToastBridge();
  const first = await renderStructure(h(bridge.ToastBridge));
  const second = await renderStructure(h(bridge.ToastBridge));

  bridge.show("first failure");
  assert.deepEqual(harness.toastCalls.at(-1), { kind: "error", message: "first failure" });

  // One split pane closes; the other tab is still on screen.
  await unmountStructure(first);
  bridge.show("second failure");
  assert.deepEqual(
    harness.toastCalls.at(-1),
    { kind: "error", message: "second failure" },
    "the surviving bridge still reports problems",
  );

  await unmountStructure(second);
});

test("D144-CE-04: the toast bridge funnels raw paths and prefixed credentials before both exits", async () => {
  resetHarness();
  const bridge = createToastBridge();
  const raw = "failed to launch C:\\Program Files (x86)\\Secret App\\bin\\run.exe now; custom failure at 'C:\\Users\\O'Brien\\My Docs\\annual report.txt'; PGPASSWORD=syntheticPGPASS789 rejected";
  const forbidden = ['Program Files', 'x86', 'Secret App', 'run.exe', "O'Brien", 'My Docs', 'annual report.txt', 'syntheticPGPASS789', 'C:\\'];
  const expectClean = (message: string, label: string) => {
    for (const marker of ['failed to launch', 'custom failure at', 'rejected', 'PGPASSWORD=[REDACTED]']) {
      assert.ok(message.includes(marker), `${label} keeps ${marker}: ${message}`);
    }
    for (const secret of forbidden) assert.ok(!message.includes(secret), `${label} must not leak ${secret}: ${message}`);
  };

  // No mounted bridge: the fallback console.warn line is the final log exit.
  const warnings: string[] = [];
  const original = console.warn;
  (console as any).warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); };
  try {
    bridge.show(raw);
  } finally {
    (console as any).warn = original;
  }
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0]!.includes('[ctrl-click-explorer]'), 'fallback keeps its log prefix');
  expectClean(warnings[0]!, 'no-bridge console fallback');

  // Mounted bridge: the host toast API receives the sanitized message.
  const mounted = await renderStructure(h(bridge.ToastBridge));
  try {
    bridge.show(raw);
    const last = harness.toastCalls.at(-1);
    assert.equal(last?.kind, 'error');
    expectClean(String(last?.message), 'host toast');
  } finally {
    await unmountStructure(mounted);
  }
});
