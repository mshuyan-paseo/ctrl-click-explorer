/**
 * R139 / C5: line-ending contract for a Windows checkout with core.autocrlf=true.
 * Text files are normalized to LF by .gitattributes; content hashes that lock the
 * synced redaction master and vector fixture must be computed on LF-normalized
 * bytes so checkout EOL policy can never turn them into false reds.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const sha256Lf = (bytes) => createHash("sha256")
  .update(Buffer.from(bytes).toString("utf8").replace(/\r\n?/g, "\n"), "utf8")
  .digest("hex");

test("R139 C5: .gitattributes fixes text files to LF and redaction hashes are stable across CRLF checkouts", () => {
  const attributes = readFileSync(join(repoRoot, ".gitattributes"), "utf8").split(/\r?\n/);
  const rules = attributes.map((line) => line.trim()).filter((line) => line.length > 0 && !line.startsWith("#"));
  assert.ok(
    rules.includes("* text=auto eol=lf"),
    `root rule must keep text files LF while text=auto leaves binaries untouched; got: ${JSON.stringify(rules)}`,
  );

  const masterPath = join(repoRoot, "shared", "private-text-redaction.ts");
  const vectorsPath = join(repoRoot, "tests", "fixtures", "path-redaction-vectors.json");
  const master = readFileSync(masterPath);
  const vectors = readFileSync(vectorsPath);
  // Simulate the same tracked blobs materialized by a core.autocrlf=true checkout.
  const asCrlf = (bytes) => Buffer.from(Buffer.from(bytes).toString("utf8").replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n"), "utf8");
  for (const [label, raw, expected] of [
    ["master as checked out", master, "28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f"],
    ["master with CRLF", asCrlf(master), "28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f"],
    ["vectors as checked out", vectors, "dcb110af748cc42c63794c2e4fc6e9cf71c2c0580aa26a21a2a2e4971685524d"],
    ["vectors with CRLF", asCrlf(vectors), "dcb110af748cc42c63794c2e4fc6e9cf71c2c0580aa26a21a2a2e4971685524d"],
  ]) {
    assert.equal(sha256Lf(raw), expected, `${label} must hash to the LF-locked ${expected}`);
  }
  assert.ok(asCrlf(master).includes(Buffer.from("\r\n")), "CRLF simulation actually contains CRLF bytes");
});
