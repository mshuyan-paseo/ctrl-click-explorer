/**
 * R139 / C1: a direct-link open failure must keep the user's literal target path.
 *
 * The fixed title, the clicked target path (bounded raw functional context), the
 * redacted external reason and the mapping origin are separate sections. An
 * external error mentioning credentials or other private paths must never erase
 * or replace the path the user actually clicked.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { installClickExplorer } from "../client/gesture.ts";
import { MAX_UI_MESSAGE_CHARS } from "../shared/ui-error.ts";

const TITLE = "无法用系统默认程序打开\n";
const TARGET_PREFIX = "目标路径：";
const settled = () => new Promise((resolve) => setImmediate(resolve));
const DIRECT_TARGET = "C:\\Users\\O'Brien\\Private Docs\\release@v2 年度报告.pdf";
const EXTERNAL_REASON = "启动失败：failed to launch C:\\Program Files (x86)\\Vendor Secret\\bin\\runner.exe; contact leaked.r139@example.invalid; PGPASSWORD=syntheticR139PASS789; Authorization: Bearer syntheticR139BearerToken0123456789 denied";

function harness({ resolve, open, mappings = [] }) {
  let handler;
  const errors = [];
  const doc = {
    addEventListener(name, fn, capture) { assert.equal(name, "click"); assert.equal(capture, true); handler = fn; },
    removeEventListener() {},
    defaultView: undefined,
  };
  const desktop = { platform: "win32", editor: { listTargets: async () => [{ id: "explorer", kind: "file-manager" }], openTarget: async () => {} } };
  const cleanup = installClickExplorer({
    openPath: async (...args) => open?.(...args),
    resolvePath: async (path) => resolve(path),
    ...(mappings.length ? { watchMappings(onChange) { onChange(mappings); return () => {}; } } : {}),
  }, {
    document: doc,
    desktop,
    showError: (message) => errors.push(message),
    confirm: async () => true,
    replayClick: () => { throw new Error("must not replay"); },
  });
  const click = (href) => {
    const anchor = { getAttribute: () => href, isConnected: true, closest: (selector) => selector === "a[href]" ? anchor : { "data-message-id": "m1" } };
    handler({
      isTrusted: true, button: 0, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      target: anchor, preventDefault() {}, stopImmediatePropagation() {},
    });
  };
  return { errors, click, cleanup };
}

function assertNoExternalSecrets(message) {
  for (const secret of [
    "Program Files", "x86", "Vendor Secret", "runner.exe",
    "leaked.r139@example.invalid", "syntheticR139PASS789", "syntheticR139BearerToken0123456789",
  ]) {
    assert.ok(!message.includes(secret), `external reason leaked ${secret}: ${message}`);
  }
}

test("R139 C1: direct open failure keeps the user's literal target path while redacting credentials and external paths in the reason", async () => {
  const event = harness({
    resolve: (path) => ({ exists: true, path, directory: "C:\\Users\\O'Brien\\Private Docs", kind: "file", realPath: path, decision: "direct", reason: "known-inert" }),
    open: async () => { throw new Error(EXTERNAL_REASON); },
  });
  try {
    event.click("C:/Users/O'Brien/Private%20Docs/release@v2%20%E5%B9%B4%E5%BA%A6%E6%8A%A5%E5%91%8A.pdf");
    await settled();
    assert.equal(event.errors.length, 1, "one real showError call");
    const message = event.errors[0];
    assert.ok(message.startsWith(`${TITLE}${TARGET_PREFIX}`), `fixed title and dedicated target section come first: ${message.slice(0, 80)}`);
    assert.ok(message.includes(`${TARGET_PREFIX}${DIRECT_TARGET}\n`), `clicked literal target path stays raw and complete (including @/apostrophe/spaces): ${message}`);
    assert.ok(!message.includes(`[邮箱已隐藏]@v2`), "the target path must not pass through the external-reason sanitizer");
    assert.ok(message.includes("启动失败"), `external reason prefix kept: ${message}`);
    assert.ok(message.includes("[路径已隐藏]"), `external other path redacted: ${message}`);
    assert.ok(message.includes("[邮箱已隐藏]"), `external email redacted: ${message}`);
    assert.ok(message.includes("PGPASSWORD=[REDACTED]"), `external credential redacted: ${message}`);
    assert.ok(message.includes("denied"), `external reason tail kept: ${message}`);
    assertNoExternalSecrets(message);
    assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `notice stays <=1000: ${message.length}`);
  } finally {
    event.cleanup();
  }
});

test("R139 C1: extreme direct target and verbose credentialed reason are each bounded inside 1000 chars without losing path head/tail or redaction", async () => {
  const longTarget = `C:\\work\\${"deep-segment\\".repeat(40)}report final.md`;
  assert.ok(longTarget.length > 500, "fixture target exceeds any reasonable inline budget");
  const reason = `启动失败：contact leaked.r139@example.invalid PGPASSWORD=syntheticR139PASS789 backup 'D:\\CorpSecrets\\annual report.txt' failed ${"verbosity ".repeat(200)}end-of-reason`;
  const event = harness({
    resolve: (path) => ({ exists: true, path, directory: "C:\\work", kind: "file", realPath: path, decision: "direct", reason: "known-inert" }),
    open: async () => { throw new Error(reason); },
  });
  try {
    event.click(`C:/work/${"deep-segment/".repeat(40)}report%20final.md`);
    await settled();
    assert.equal(event.errors.length, 1);
    const message = event.errors[0];
    assert.ok(message.startsWith(`${TITLE}${TARGET_PREFIX}`), `fixed title and target label preserved: ${message.slice(0, 80)}`);
    assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `extreme notice stays <=1000: ${message.length}`);
    assert.ok(message.includes("目标路径：C:\\work\\deep-segment\\"), `target head survives: ${message.slice(0, 160)}`);
    assert.ok(message.includes("report final.md"), `target filename tail survives: ${message.slice(0, 360)}`);
    assert.ok(!message.includes(longTarget), "the extreme target is bounded, not emitted whole");
    for (const marker of ["启动失败", "[邮箱已隐藏]", "PGPASSWORD=[REDACTED]", "[路径已隐藏]", "…[truncated]"]) {
      assert.ok(message.includes(marker), `bounded notice keeps marker ${marker}: ${message}`);
    }
    for (const secret of ["leaked.r139@example.invalid", "syntheticR139PASS789", "CorpSecrets", "annual report.txt", "end-of-reason"]) {
      assert.ok(!message.includes(secret), `bounded notice must not leak/retain ${secret}: ${message}`);
    }
  } finally {
    event.cleanup();
  }
});

test("R139 C1: mapped failure keeps title, literal target, sanitized reason and complete mapping origin in the bounded notice", async () => {
  const event = harness({
    mappings: [{ linux: "/e/", windows: "E:\\" }],
    resolve: (path) => ({ exists: true, path, directory: "E:\\work", kind: "file", realPath: path, decision: "direct", reason: "known-inert" }),
    open: async () => { throw new Error(EXTERNAL_REASON); },
  });
  try {
    event.click("/e/work/secret-draft.md");
    await settled();
    assert.equal(event.errors.length, 1);
    const message = event.errors[0];
    const origin = "\n\n链接中的 Linux 路径 /e/work/secret-draft.md 按“Linux 路径映射”设置换算为 E:\\work\\secret-draft.md；如果本机位置不同，请在设置中调整映射。";
    assert.ok(message.startsWith(`${TITLE}${TARGET_PREFIX}E:\\work\\secret-draft.md\n`), `title and literal mapped target kept: ${message.slice(0, 120)}`);
    assert.ok(message.includes(origin), `complete mapping origin stays raw: ${message.slice(-180)}`);
    for (const marker of ["启动失败", "[路径已隐藏]", "[邮箱已隐藏]", "PGPASSWORD=[REDACTED]", "denied"]) {
      assert.ok(message.includes(marker), `mapped notice keeps ${marker}: ${message}`);
    }
    assertNoExternalSecrets(message);
    assert.ok(message.length <= MAX_UI_MESSAGE_CHARS, `mapped notice stays <=1000: ${message.length}`);
  } finally {
    event.cleanup();
  }
});
