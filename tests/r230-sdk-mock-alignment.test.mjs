/**
 * R230: pure-0.23.0 convergence. @getpaseo/plugin@0.23.0 adds its tenth root runtime
 * export DirectoryFieldValueSchema, re-exported from @getpaseo/protocol/dist/provider-config.js.
 * The UI-structure SDK stand-in must expose the same value semantics, the alignment guard
 * must pass against the installed 0.23.0 packages, and package/lock/manifest must pin
 * Paseo 0.23.0 while the plugin version stays 0.5.10 (feature branch only, no release).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as realSdk from "@getpaseo/plugin";
import * as sdkMock from "../scripts/ui-structure/sdk-mock.ts";
import { mockValueExports, resolveSdkDir, runAlignmentGuard } from "../scripts/ui-structure/alignment-guard.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(readFileSync(join(repoRoot, rel), "utf8"));
const mockFile = join(repoRoot, "scripts", "ui-structure", "sdk-mock.ts");

function outcome(schema, input) {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((issue) => ({ code: issue.code, path: [...issue.path], message: issue.message })),
  };
}

test("R230 SDK 0.23.0: sdk-mock exports DirectoryFieldValueSchema as the tenth root value export", () => {
  assert.equal(typeof realSdk.DirectoryFieldValueSchema?.safeParse, "function", "installed @getpaseo/plugin must be 0.23.0");
  assert.equal(typeof sdkMock.DirectoryFieldValueSchema?.safeParse, "function", "sdk-mock must export DirectoryFieldValueSchema");
  const mockNames = mockValueExports(mockFile);
  assert.equal(mockNames.length, 10, "the root entry has ten runtime value exports in 0.23.0");
  assert.ok(mockNames.includes("DirectoryFieldValueSchema"));
  assert.deepEqual(mockNames, Object.keys(realSdk).sort(), "sdk-mock runtime values equal the installed SDK's runtime exports");
});

test("R230 SDK 0.23.0: DirectoryFieldValueSchema accepts managed and trims custom paths like the real SDK", () => {
  const valid = [
    { mode: "managed" },
    { mode: "custom", path: "  C:\\work\\repo  " },
    { mode: "custom", path: "/home/user/project" },
    { mode: "custom", path: "\t/repo with spaces\n" },
  ];
  for (const input of valid) {
    const real = realSdk.DirectoryFieldValueSchema.safeParse(input);
    const mock = sdkMock.DirectoryFieldValueSchema.safeParse(input);
    assert.equal(real.success, true, `real SDK accepts ${JSON.stringify(input)}`);
    assert.equal(mock.success, true, `sdk-mock accepts ${JSON.stringify(input)}`);
    assert.deepEqual(mock.data, real.data);
  }
  assert.deepEqual(sdkMock.DirectoryFieldValueSchema.parse({ mode: "managed", path: "ignored" }), { mode: "managed" });
  assert.deepEqual(sdkMock.DirectoryFieldValueSchema.parse({ mode: "custom", path: "  C:\\work\\repo  " }), {
    mode: "custom",
    path: "C:\\work\\repo",
  });
});

test("R230 SDK 0.23.0: DirectoryFieldValueSchema rejects blank custom paths and unknown modes exactly like the real SDK", () => {
  const invalid = [
    { mode: "custom", path: "" },
    { mode: "custom", path: "   " },
    { mode: "custom", path: "\t\n" },
    { mode: "custom" },
    { mode: "custom", path: 42 },
    { mode: "unknown" },
    {},
  ];
  for (const input of invalid) {
    const real = outcome(realSdk.DirectoryFieldValueSchema, input);
    const mock = outcome(sdkMock.DirectoryFieldValueSchema, input);
    assert.equal(real.success, false, `real SDK rejects ${JSON.stringify(input)}`);
    assert.deepEqual(mock, real, `sdk-mock matches the SDK outcome for ${JSON.stringify(input)}`);
  }
});

test("R230 SDK 0.23.0: alignment guard passes against the installed SDK with ten root value exports", () => {
  const pkg = readJson("package.json");
  const sdkPin = pkg.devDependencies["@getpaseo/plugin"];
  assert.match(sdkPin, /^0\.23\.\d+$/);
  const result = runAlignmentGuard({ sdkDir: resolveSdkDir(import.meta.url) });
  assert.equal(result.sdkVersion, sdkPin);
  assert.deepEqual(result.problems, []);
  assert.equal(result.ok, true);
  const root = result.counts.find((count) => count.entry === "@getpaseo/plugin");
  assert.deepEqual(root, { entry: "@getpaseo/plugin", sdk: 10, mock: 10 });
});

test("R230 SDK 0.23.0: plugin pin, lockfile and manifest require Paseo 0.23.0 with consistent semver across package, lockfile and manifest", () => {
  const pkg = readJson("package.json");
  const lock = readJson("package-lock.json");
  const manifest = readJson("paseo-plugin.json");
  const sdkPin = pkg.devDependencies["@getpaseo/plugin"];
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(sdkPin, /^0\.23\.\d+$/);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[""].version, pkg.version);
  assert.equal(lock.packages[""].devDependencies["@getpaseo/plugin"], sdkPin);
  for (const name of ["plugin", "protocol", "client", "relay"]) {
    assert.equal(lock.packages[`node_modules/@getpaseo/${name}`]?.version, sdkPin, `lockfile @getpaseo/${name}`);
  }
  assert.equal(manifest.description.startsWith(`v${pkg.version} · `), true);
  assert.equal(manifest.requirements.paseo, ">=0.23.0");
});
