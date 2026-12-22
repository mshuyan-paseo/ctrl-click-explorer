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

test("D144-CE-04: toast bridge keeps assembled UI paths for the host toast but redacts the whole no-bridge log line", async () => {
  resetHarness();
  const bridge = createToastBridge();
  // D146-N ruling: gesture.ts assembles the UI notice as visible raw target /
  // mapping paths + an already-sanitized external reason. The ONLY production
  // caller of bridge.show is index.client's showError, which gesture alone calls.
  const mappedBefore = "/e/work/O'Brien draft.md";
  const mappedAfter = "E:\\work\\O'Brien draft.md";
  const sanitizedReason = "启动失败：failed to open [路径已隐藏]; backup ~; contact [邮箱已隐藏]; PGPASSWORD=[REDACTED] denied";
  const assembled = `无法用系统默认程序打开\n${sanitizedReason}\n\n链接中的 Linux 路径 ${mappedBefore} 按“Linux 路径映射”设置换算为 ${mappedAfter}；如果本机位置不同，请在设置中调整映射。`;

  // No mounted bridge: the fallback console.warn line is the final log exit.
  // It is a LOG surface, so the whole line — including the otherwise visible
  // user target/mapping paths — must be redacted and capped.
  const warnings: string[] = [];
  const original = console.warn;
  (console as any).warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); };
  try {
    bridge.show(assembled);
  } finally {
    (console as any).warn = original;
  }
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0]!.includes('[ctrl-click-explorer]'), 'fallback keeps its log prefix');
  for (const marker of ['无法用系统默认程序打开', '启动失败', 'PGPASSWORD=[REDACTED]', '[邮箱已隐藏]', '调整映射']) {
    assert.ok(warnings[0]!.includes(marker), `no-bridge log keeps ${marker}: ${warnings[0]}`);
  }
  for (const secret of ["O'Brien", 'Private Docs', 'Annual Report.txt', 'C:\\Users', 'E:\\work', '/e/work']) {
    assert.ok(!warnings[0]!.includes(secret), `no-bridge log must not leak ${secret}: ${warnings[0]}`);
  }
  assert.ok(!warnings[0]!.includes('\n'), 'no-bridge log stays single-line');

  // Mounted bridge: the host toast is the local UI exit and receives the
  // assembled message verbatim — no second whole-message redaction that would
  // hide the user's target/mapping paths again.
  const mounted = await renderStructure(h(bridge.ToastBridge));
  try {
    bridge.show(assembled);
    const last = harness.toastCalls.at(-1);
    assert.equal(last?.kind, 'error');
    assert.equal(last?.message, assembled, 'host toast receives the assembled UI text unchanged');
    assert.ok(String(last?.message).includes(mappedBefore) && String(last?.message).includes(mappedAfter), 'mapped before/after paths remain visible to the user');
  } finally {
    await unmountStructure(mounted);
  }
});
