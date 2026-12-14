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
