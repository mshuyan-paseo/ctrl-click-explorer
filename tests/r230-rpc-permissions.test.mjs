/**
 * R230 (S-B6): the three management RPCs and the path-mappings subscription
 * declare their daemon permission explicitly. @getpaseo/plugin@0.23.0 validates
 * `permissions`; omitting it would silently rely on the host's internal default
 * instead of a reviewable contract. Declaring ["daemon.manage"] keeps the
 * existing boundary exactly (no broader and no narrower permission set).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveLocalPath } from "../shared/resolve-path.ts";
import { openLocalPath } from "../shared/open-path.ts";
import { desktopDiagnosticRpc } from "../shared/diagnostic.ts";
import { pathMappingsWatch } from "../shared/path-mapping.ts";

const DAEMON_MANAGE = ["daemon.manage"];

test("R230 S-B6: local-path.resolve explicitly declares permissions ['daemon.manage']", () => {
  assert.equal(resolveLocalPath.name, "local-path.resolve");
  assert.ok(Array.isArray(resolveLocalPath.permissions), "permissions must be declared on the contract, not left to the host default");
  assert.deepEqual(resolveLocalPath.permissions, DAEMON_MANAGE);
});

test("R230 S-B6: local-path.open explicitly declares permissions ['daemon.manage']", () => {
  assert.equal(openLocalPath.name, "local-path.open");
  assert.ok(Array.isArray(openLocalPath.permissions), "permissions must be declared on the contract, not left to the host default");
  assert.deepEqual(openLocalPath.permissions, DAEMON_MANAGE);
});

test("R230 S-B6: desktop.diagnostic explicitly declares permissions ['daemon.manage']", () => {
  assert.equal(desktopDiagnosticRpc.name, "desktop.diagnostic");
  assert.ok(Array.isArray(desktopDiagnosticRpc.permissions), "permissions must be declared on the contract, not left to the host default");
  assert.deepEqual(desktopDiagnosticRpc.permissions, DAEMON_MANAGE);
});

test("R230 S-B6: path-mappings.watch subscription explicitly declares permissions ['daemon.manage']", () => {
  assert.equal(pathMappingsWatch.name, "path-mappings.watch");
  assert.ok(Array.isArray(pathMappingsWatch.permissions), "permissions must be declared on the subscription contract, not left to the host default");
  assert.deepEqual(pathMappingsWatch.permissions, DAEMON_MANAGE);
});
