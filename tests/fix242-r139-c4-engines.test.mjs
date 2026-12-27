/**
 * R139 / C4: the repository scripts depend on Node >=22.15.0 (module.registerHooks
 * plus --experimental-strip-types). The runtime declaration is package.json
 * engines only; the plugin version and dependency pins stay untouched.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

test("R139 C4: package.json declares Node >=22.15.0, keeps released version 0.5.8 and RELEASING documents the prerequisite", () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  assert.equal(pkg.version, "0.5.8", "released plugin version stays locked on main after v0.5.8 shipped R139");
  assert.equal(pkg.engines?.node, ">=22.15.0", "package.json must declare the Node floor for the real gates");
  const releasing = readFileSync(join(repoRoot, "RELEASING.md"), "utf8");
  assert.match(releasing, /Node\.js\s*`?>=\s*22\.15\.0`|Node\s*>=\s*22\.15\.0/, "RELEASING.md states the Node >=22.15.0 prerequisite");
  assert.match(releasing, /engines\.node/, "RELEASING.md points at package.json engines.node as the source of truth");
  assert.match(releasing, /v24\.18\.0/, "RELEASING.md records the verified Node version");
});
