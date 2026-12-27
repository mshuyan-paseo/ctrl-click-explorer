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

const STABLE_SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

test("R139 C4: package.json declares Node >=22.15.0 with a stable version mirrored by lockfile/manifest, and RELEASING documents the prerequisite", () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(repoRoot, "package-lock.json"), "utf8"));
  const manifest = JSON.parse(readFileSync(join(repoRoot, "paseo-plugin.json"), "utf8"));
  // R139 C4 guards the engine floor/dependency/docs contract, not a frozen release number. release.mjs bumps
  // package.json before re-running this gate on the target tree, so only format + all local version-source
  // agreement are pinned here (package.json is the authority; this repo has no shared/version.ts).
  assert.equal(typeof pkg.version, "string", "package.json version must be a string");
  assert.match(pkg.version, STABLE_SEMVER, "package.json version must be a stable X.Y.Z semver");
  assert.equal(lock.version, pkg.version, "package-lock.json version must mirror package.json");
  assert.equal(lock.packages?.[""]?.version, pkg.version, "package-lock.json root package version must mirror package.json");
  assert.ok(manifest.description.startsWith(`v${pkg.version} · `), `paseo-plugin.json description must start with v${pkg.version} · `);
  assert.equal(pkg.engines?.node, ">=22.15.0", "package.json must declare the Node floor for the real gates");
  const releasing = readFileSync(join(repoRoot, "RELEASING.md"), "utf8");
  assert.match(releasing, /Node\.js\s*`?>=\s*22\.15\.0`|Node\s*>=\s*22\.15\.0/, "RELEASING.md states the Node >=22.15.0 prerequisite");
  assert.match(releasing, /engines\.node/, "RELEASING.md points at package.json engines.node as the source of truth");
  assert.match(releasing, /v24\.18\.0/, "RELEASING.md records the verified Node version");
});
