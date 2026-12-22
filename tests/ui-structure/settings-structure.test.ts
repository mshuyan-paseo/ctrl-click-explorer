/**
 * canonical-v3 G2 runtime structure scenarios for client/settings.tsx (PathMappingSettings, the
 * only settings screen in this repo). Renders the REAL component through the faithful host
 * doubles and asserts the converged structure contract (U5 at most one row per card slot,
 * U2 card-slot/Section parents, U4 no nested cards, U1 no text in Section trailing, U3 non-empty
 * labels).
 *
 * Coverage: loading / invalid(error) / empty / full / saving-disabled / max-mappings-locked /
 * saveError / compact render / add-mapping / remove-mapping / reset interactions. This screen has
 * no collapsible sections and does not branch on layout (compact render proves structure parity).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { act } from "react-test-renderer";
import { renderStructure, assertCleanStructure, structureStats, unmountStructure } from "../../scripts/ui-structure/structure-check.ts";
import { harness, resetHarness } from "../../scripts/ui-structure/harness-state.ts";
import { PathMappingSettings } from "../../client/settings.tsx";
import { pathMappingSettings, MAX_PATH_MAPPINGS } from "../../shared/path-mapping.ts";

const props = { theme: { colors: {} }, host: { id: "h", label: "H" }, layout: { compact: false, platform: "web" } } as any;

function ready(values: unknown, extra: Record<string, unknown> = {}) {
  return {
    status: "ready",
    values: pathMappingSettings.schema.parse(values),
    revision: "1",
    saving: false,
    saveError: null,
    save: async () => true,
    reload: async () => {},
    reset: async () => true,
    ...extra,
  };
}

const fullMappings = [
  { linux: "/e/", windows: "E:\\" },
  { linux: "/d/work/", windows: "D:\\work\\" },
];

function countActions(renderer: any, label: string): number {
  return renderer.root.findAll((n: any) => typeof n.type === "string" && n.props?.label === label).length;
}

test("loading: structure clean and renders the host Loading state", async () => {
  resetHarness();
  harness.settingsOverride = { status: "loading" };
  const renderer = await renderStructure(h(PathMappingSettings, props));
  assertCleanStructure(renderer.toJSON());
  assert.equal(renderer.root.findAllByType("Loading" as any).length, 1);
  assert.equal(renderer.root.findAllByType("SettingsCard" as any).length, 0, "the transient loading state is not wrapped in a card");
  assert.equal(
    renderer.root.findAll(
      (node) => (node.children ?? []).some((child) => typeof child === "string" && child.includes("正在读取")),
    ).length,
    0,
    "the transient state no longer invents a host row",
  );
  await unmountStructure(renderer);
});

test("invalid (error): structure clean, retry + reset actions present", async () => {
  resetHarness();
  harness.settingsOverride = { status: "invalid", error: "settings read failed" };
  const renderer = await renderStructure(h(PathMappingSettings, props));
  assertCleanStructure(renderer.toJSON());
  assert.ok(countActions(renderer, "重新读取") >= 1);
  assert.ok(countActions(renderer, "恢复默认映射") >= 1);
  await unmountStructure(renderer);
});

test("empty defaults: structure clean, no mapping cards", async () => {
  resetHarness(); // useSettings defaults to ready with schema.parse({}) -> mappings []
  const renderer = await renderStructure(h(PathMappingSettings, props));
  const result = assertCleanStructure(renderer.toJSON());
  assert.ok(result.stats.cards >= 2, `expected description + action cards, got ${result.stats.cards}`);
  assert.equal(countActions(renderer, "删除这条映射"), 0);
  await unmountStructure(renderer);
});

test("full data (two mappings): structure clean, per-mapping sibling cards", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: fullMappings });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  const result = assertCleanStructure(renderer.toJSON());
  assert.equal(countActions(renderer, "删除这条映射"), 2);
  assert.ok(result.stats.cards >= 4, `description + 2 mapping + action cards expected, got ${result.stats.cards}`);
  await unmountStructure(renderer);
});

test("saving (rows disabled/locked): structure clean", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: fullMappings }, { saving: true });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  assertCleanStructure(renderer.toJSON());
  assert.equal(renderer.root.findByProps({ label: "保存映射" }).props.disabled, true);
  assert.equal(renderer.root.findByProps({ label: "添加映射" }).props.disabled, true);
  assert.equal(renderer.root.findAll((n: any) => typeof n.type === "string" && n.props?.label === "删除这条映射")[0].props.disabled, true);
  await unmountStructure(renderer);
});

test("max mappings (add locked): structure clean", async () => {
  resetHarness();
  const mappings = Array.from({ length: MAX_PATH_MAPPINGS }, (_, i) => ({ linux: `/e${i}/`, windows: `E:\\d${i}\\` }));
  harness.settingsOverride = ready({ mappings });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  assertCleanStructure(renderer.toJSON());
  assert.equal(renderer.root.findByProps({ label: "添加映射" }).props.disabled, true);
  assert.equal(countActions(renderer, "删除这条映射"), MAX_PATH_MAPPINGS);
  await unmountStructure(renderer);
});

test("saveError notice: structure clean", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: fullMappings }, { saveError: "conflict" });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  assertCleanStructure(renderer.toJSON());
  await unmountStructure(renderer);
});

test("a failed save shows the real saveError instead of the generic conflict hint", async () => {
  resetHarness();
  // Faithful Paseo useSettings timing: saveError is null before the click;
  // save() triggers a re-render carrying a new snapshot with non-null saveError
  // and resolves false.
  harness.settingsOverride = ready(
    { mappings: [] },
    {
      saveError: null,
      save: async () => {
        harness.settingsOverride = ready({ mappings: [] }, { saveError: "设置写入磁盘失败：EACCES" });
        return false;
      },
    },
  );
  const renderer = await renderStructure(h(PathMappingSettings, props));
  await act(async () => {
    await renderer.root.findByProps({ label: "保存映射" }).props.onPress();
  });
  await act(async () => {
    renderer.update(h(PathMappingSettings, props));
  });
  assert.equal(renderer.root.findByProps({ label: "保存映射" }).props.hint, "设置写入磁盘失败：EACCES");
  await unmountStructure(renderer);
});

test("a plain save conflict keeps the generic retry hint", async () => {
  resetHarness();
  harness.settingsOverride = ready(
    { mappings: [] },
    {
      saveError: null,
      save: async () => {
        harness.settingsOverride = ready({ mappings: [] }, { saveError: null });
        return false;
      },
    },
  );
  const renderer = await renderStructure(h(PathMappingSettings, props));
  await act(async () => {
    await renderer.root.findByProps({ label: "保存映射" }).props.onPress();
  });
  await act(async () => {
    renderer.update(h(PathMappingSettings, props));
  });
  assert.equal(renderer.root.findByProps({ label: "保存映射" }).props.hint, "未保存：设置已在别处修改，请重新读取后再试。");
  await unmountStructure(renderer);
});

test("D144-CE-05: a host saveError with private paths and a prefixed credential is funneled, reason kept", async () => {
  resetHarness();
  const raw = "保存失败：failed to write C:\\Users\\O'Brien\\Private Docs\\Annual Report.txt; PGPASSWORD=syntheticPGPASS123 rejected";
  harness.settingsOverride = ready({ mappings: [] }, { saveError: raw });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  try {
    const hint = String(renderer.root.findByProps({ label: "保存映射" }).props.hint);
    for (const marker of ['保存失败', 'failed to write', 'rejected', 'PGPASSWORD=[REDACTED]']) {
      assert.ok(hint.includes(marker), `hint keeps ${marker}: ${hint}`);
    }
    for (const secret of ["O'Brien", 'Private Docs', 'Annual Report.txt', 'syntheticPGPASS123', 'C:\\Users']) {
      assert.ok(!hint.includes(secret), `settings hint must not leak ${secret}: ${hint}`);
    }
  } finally {
    await unmountStructure(renderer);
  }
});

test("compact render: structure identical (screen does not branch on layout)", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: fullMappings });
  const wide = await renderStructure(h(PathMappingSettings, props));
  const compact = await renderStructure(h(PathMappingSettings, { ...props, layout: { compact: true, platform: "ios" } } as any));
  assertCleanStructure(wide.toJSON());
  assertCleanStructure(compact.toJSON());
  assert.deepEqual(structureStats(compact.toJSON()), structureStats(wide.toJSON()));
  await unmountStructure(wide);
  await unmountStructure(compact);
});

test("interaction: add a mapping — new sibling card stays clean", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: [] });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  const before = structureStats(renderer.toJSON()).cards;
  await act(async () => {
    renderer.root.findByProps({ label: "添加映射" }).props.onPress();
  });
  assertCleanStructure(renderer.toJSON());
  assert.equal(countActions(renderer, "删除这条映射"), 1);
  assert.equal(structureStats(renderer.toJSON()).cards, before + 1);
  await unmountStructure(renderer);
});

test("interaction: remove a mapping — remaining cards stay clean", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: fullMappings });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  await act(async () => {
    renderer.root.findAll((n: any) => typeof n.type === "string" && n.props?.label === "删除这条映射")[0].props.onPress();
  });
  assertCleanStructure(renderer.toJSON());
  assert.equal(countActions(renderer, "删除这条映射"), 1);
  await unmountStructure(renderer);
});

test("interaction: reset defaults — structure clean", async () => {
  resetHarness();
  harness.settingsOverride = ready({ mappings: fullMappings });
  const renderer = await renderStructure(h(PathMappingSettings, props));
  await act(async () => {
    renderer.root.findByProps({ label: "恢复默认映射" }).props.onPress();
  });
  assertCleanStructure(renderer.toJSON());
  await unmountStructure(renderer);
});
