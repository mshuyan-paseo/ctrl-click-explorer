/**
 * Dispatch 220-A / CCE-218B-DOC-01: lock the authoritative REQUIREMENTS.md structure and the
 * byte-level Markdown hygiene of this repo. The 218-B insertion accidentally moved REQ-07
 * acceptance item 7 after the validation-level block and placed its change record before the
 * "需求变更记录" heading; these deterministic checks catch both regressions.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requirementsPath = path.join(repoRoot, "REQUIREMENTS.md");

function readRequirements() {
  return fs.readFileSync(requirementsPath, "utf8");
}

function sectionBetween(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  assert.ok(start >= 0, `missing section marker: ${startMarker}`);
  const end = endMarker ? text.indexOf(endMarker, start + startMarker.length) : -1;
  return text.slice(start, end >= 0 ? end : text.length);
}

test("220-A CCE-218B-DOC-01: REQ-07 acceptance item 7 and the 218-B change record live in their authoritative sections", () => {
  const text = readRequirements();

  // 1. REQ-07 acceptance list is contiguous 1..7 and item 7 sits BEFORE the validation blocks.
  const req07 = sectionBetween(text, "### REQ-07：", "\n### REQ-08：");
  const acceptStart = req07.indexOf("- 验收场景与真实宿主契约：");
  const levelStart = req07.indexOf("\n- 验证级别：", acceptStart);
  const autoStart = req07.indexOf("\n- 自动化验证：", acceptStart);
  assert.ok(acceptStart >= 0 && levelStart > acceptStart && autoStart > levelStart, "REQ-07 keeps 验收场景 -> 验证级别 -> 自动化验证 order");
  const acceptanceBlock = req07.slice(acceptStart, levelStart);
  const itemNumbers = [...acceptanceBlock.matchAll(/^  (\d+)\. /gm)].map((match) => Number(match[1]));
  assert.deepEqual(itemNumbers, [1, 2, 3, 4, 5, 6, 7], "REQ-07 numbered acceptance items are contiguous 1..7 inside the acceptance block");
  assert.match(acceptanceBlock, /^  7\. \*\*连字符\/IDN\/引号 local-part\/紧邻中文的现行闭集边界（原 218-B，按 229-1 母版更新）\*\*/m, "item 7 is the updated 218-B boundary regression under the 229-1 master, inside the acceptance list");
  const afterLevel = req07.slice(levelStart);
  assert.doesNotMatch(afterLevel, /连字符\/IDN\/引号 local-part\/紧邻中文的现行闭集边界/, "item 7 is not stranded after the validation-level block");
  const autoBindingBlock = req07.slice(autoStart);
  assert.doesNotMatch(autoBindingBlock, /^  7\. /m, "no numbered acceptance item leaks into the automation binding block");

  // 2. The 218-B change record is back under "需求变更记录" (latest first), not in non-goals.
  const nonGoals = sectionBetween(text, "## 非目标与显式取舍", "\n## 需求变更记录");
  assert.doesNotMatch(nonGoals, /^- `2026-12-24`（派单 218-B/m, "218-B change record must not sit in 非目标与显式取舍");
  assert.doesNotMatch(nonGoals, /^- `\d{4}-\d{2}-\d{2}`/m, "non-goals section contains no dated change records");
  const changeLogStart = text.indexOf("\n## 需求变更记录");
  assert.ok(changeLogStart >= 0, "需求变更记录 heading exists");
  const changeLog = text.slice(changeLogStart);
  const firstRecord = changeLog.search(/^- `\d{4}-\d{2}-\d{2}`/m);
  assert.ok(firstRecord >= 0, "change log contains dated records after the heading");
  assert.ok(
    changeLog.slice(firstRecord).startsWith("- `2026-12-30`（R230（Wave 2B）纯 `0.23.0` 收敛与显式 RPC 权限"),
    "the newest record is the R230 Wave 2B SDK 0.23.0 / explicit RPC permissions entry",
  );
  assert.ok(
    changeLog.indexOf("R230（Wave 2B）纯 `0.23.0` 收敛与显式 RPC 权限") < changeLog.indexOf("R139 r3 发版门禁高负载失败根治"),
    "the R230 record is listed before the retained R139 r3 record",
  );
  assert.ok(
    changeLog.indexOf("R139 r3 发版门禁高负载失败根治") < changeLog.indexOf("R139 r2 / 跨机独立审查"),
    "the R139 r3 record is listed before the retained r2 rework record",
  );
  assert.ok(
    changeLog.indexOf("R139 r2 / 跨机独立审查") < changeLog.indexOf("R139 / 242 轮全量深审"),
    "the R139 r2 rework record is listed before the retained r1 five-item fix record",
  );
  assert.ok(
    changeLog.indexOf("R139 r2 / 跨机独立审查") < changeLog.indexOf("R139 / 242 轮全量深审"),
    "the R139 r2 rework record is listed before the retained r1 five-item fix record",
  );
  assert.ok(
    changeLog.indexOf("R139 r2 / 跨机独立审查") < changeLog.indexOf("派单 240-H / R98"),
    "the R139 r2 rework record is listed before the retained 240-H / R98 sync record",
  );
  assert.ok(
    changeLog.indexOf("R139 / 242 轮全量深审") < changeLog.indexOf("派单 240-H / R98"),
    "the R139 r1 five-item fix record is listed before the retained 240-H / R98 sync record",
  );
  assert.ok(
    changeLog.indexOf("R139 / 242 轮全量深审") < changeLog.indexOf("审查 234-R83 修复"),
    "the R139 record is listed before the prior R83 review-fix record",
  );
  assert.ok(
    changeLog.indexOf("派单 240-H / R98") < changeLog.indexOf("审查 234-R83 修复"),
    "the R98 sync record is listed before the prior R83 review-fix record",
  );
  assert.ok(
    changeLog.indexOf("审查 234-R83 修复") < changeLog.indexOf("同步 229-1 共享脱敏母版"),
    "the R83 review-fix record is listed before the prior 229-1 sync record",
  );
  assert.ok(
    changeLog.indexOf("同步 229-1 共享脱敏母版") < changeLog.indexOf("可执行文件确认重设计"),
    "the 229-1 redaction sync record is listed before the executable-confirmation redesign record",
  );
  assert.ok(
    changeLog.indexOf("可执行文件确认重设计") < changeLog.indexOf("派单 228-B 阶段二"),
    "the redesign and its 229-1 sync are listed before the retained 228-B history",
  );
  const ordered = [...changeLog.matchAll(/^- `\d{4}-\d{2}-\d{2}`（派单 (\d+-[A-Z])/gm)].map((match) => match[1]);
  // This filtered list names only dispatch-labelled entries; plain-Chinese records above are checked separately.
  assert.equal(ordered[0], "240-H", "latest 240-H / R98 sync record is first under 需求变更记录");
  assert.equal(ordered[1], "228-B", "latest 228-B stage-2 record follows R98 under 需求变更记录");
  assert.equal(ordered[2], "228-B", "the 228-B stage-1 record follows stage 2 under 需求变更记录");
  assert.equal(ordered[3], "224-B", "the 224-B stage-2 record follows 228-B under 需求变更记录");
  assert.equal(ordered[4], "224-B", "the 224-B stage-1 record follows stage 2 under 需求变更记录");
  assert.equal(ordered[5], "220-A", "the 220-A stage-2 record follows under 需求变更记录");
  assert.equal(ordered[6], "220-A", "the 220-A stage-1 record follows stage 2 under 需求变更记录");
  assert.equal(ordered[7], "218-B", "the repaired 218-B record is the next later historical entry under 需求变更记录");
  assert.ok(ordered.includes("215-B") && ordered.includes("207-D"), "historical 215-B/207-D change records stay after it");
  assert.ok(changeLog.indexOf("派单 228-B 阶段二") < changeLog.indexOf("派单 228-B 阶段一"), "228-B stage-2 record is listed before stage-1");
  assert.ok(changeLog.indexOf("派单 228-B 阶段一") < changeLog.indexOf("派单 224-B 阶段二"), "228-B stage-1 record is listed before 224-B stage-2");
  assert.ok(changeLog.indexOf("派单 224-B 阶段二") < changeLog.indexOf("派单 224-B 阶段一"), "224-B stage-2 record is listed before stage-1");
  assert.ok(changeLog.indexOf("派单 224-B 阶段一") < changeLog.indexOf("派单 220-A 阶段二"), "224-B records precede 220-A stage 2");
  assert.ok(changeLog.indexOf("派单 220-A 阶段二") < changeLog.indexOf("派单 220-A 阶段一"), "stage-2 220-A record is listed before stage-1");
  assert.ok(changeLog.indexOf("派单 220-A 阶段一") < changeLog.indexOf("派单 218-B"), "220-A records precede 218-B in the change log");
  assert.ok(changeLog.indexOf("派单 218-B") < changeLog.indexOf("派单 215-B"), "218-B record precedes the older 215-B record");

  // 3. "最后更新" summary is refreshed to the current plain-Chinese state.
  const lastUpdated = text.split(/\r?\n/).find((line) => line.startsWith("- 最后更新："));
  assert.ok(lastUpdated, "最后更新 line exists");
  assert.match(lastUpdated, /R98/, "last-updated summary names the R98 redaction-master sync");
  assert.match(lastUpdated, /28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f/, "last-updated summary records the authoritative R98 redaction master hash");
  assert.match(lastUpdated, /190,312 字节/, "last-updated summary records the R98 master byte size");
  assert.match(lastUpdated, /560 条/, "last-updated summary records the 560-entry shared vector fixture");
  assert.match(lastUpdated, /dcb110af/, "last-updated summary records the unchanged vector fixture hash");
  assert.match(lastUpdated, /0\.5\.7/, "last-updated summary keeps the current plugin version");
  assert.match(lastUpdated, /0\.22\.4/, "last-updated summary keeps the current SDK baseline");
  assert.match(lastUpdated, /desktop-bridge-failed/, "last-updated summary records the audited bridge-failure behavior");
  assert.match(lastUpdated, /daemon-identity-failed/, "last-updated summary records the audited daemon-identity-failure behavior");
  assert.doesNotMatch(lastUpdated, /派单/, "current last-updated summary uses plain Chinese without internal dispatch labels");
});

test("220-A CCE-218B-DOC-01: every repo Markdown is free of stray CR and non-LF/TAB C0 control bytes", () => {
  const skipDirs = new Set([".git", "node_modules", "dist"]);
  const markdownFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) walk(path.join(dir, entry.name));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
        markdownFiles.push(path.join(dir, entry.name));
      }
    }
  };
  walk(repoRoot);
  assert.ok(markdownFiles.length >= 4, "all repo Markdown files are scanned");
  const violations = [];
  for (const file of markdownFiles) {
    const bytes = fs.readFileSync(file);
    let line = 1;
    for (let i = 0; i < bytes.length; i += 1) {
      const byte = bytes[i];
      if (byte === 0x0a) line += 1;
      else if (byte === 0x0d) {
        if (bytes[i + 1] !== 0x0a) violations.push(`${path.relative(repoRoot, file)}:${line}:offset=${i}: lone CR`);
      } else if (byte < 0x20 && byte !== 0x09) {
        violations.push(`${path.relative(repoRoot, file)}:${line}:offset=${i}: C0 U+${byte.toString(16).toUpperCase().padStart(4, "0")}`);
      }
    }
  }
  assert.deepEqual(violations, [], "no stray CR and no C0 control bytes other than LF/TAB in repo Markdown");
});
