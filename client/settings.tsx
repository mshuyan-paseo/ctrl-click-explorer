import { useEffect, useState } from "react";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Loading, SettingsAction, SettingsCard, SettingsInput, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";
import {
  MAX_PATH_MAPPINGS,
  pathMappingSettings,
  validateMappingRows,
  type MappingRowErrors,
  type PathMapping,
} from "../shared/path-mapping.ts";
import { sanitizeUiError } from "../shared/ui-error.ts";

type Row = PathMapping & { key: number };

let nextKey = 0;
const toRows = (mappings: readonly PathMapping[]): Row[] => mappings.map((mapping) => ({ ...mapping, key: nextKey++ }));

type SaveFeedback = { kind: "none" } | { kind: "saved" } | { kind: "validation" } | { kind: "failed" };

export function PathMappingSettings(_props: PluginSurfaceProps) {
  const settings = useSettings(pathMappingSettings);
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<MappingRowErrors[]>([]);
  const [feedback, setFeedback] = useState<SaveFeedback>({ kind: "none" });
  const revision = settings.status === "ready" ? settings.revision : null;

  useEffect(() => {
    if (settings.status === "ready") {
      setRows(toRows(settings.values.mappings));
      setErrors([]);
    }
    // Reload rows only when the stored document changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  if (settings.status === "loading") {
    // The host's Loading fills the panel. Wrapping it in SettingsCard would add
    // empty chrome around a transient state the user cannot act on.
    return <Loading />;
  }
  if (settings.status !== "ready") {
    return (
      <SettingsSection title="Linux 路径映射">
        <SettingsCard>
          <SettingsRow label="暂时无法读取路径映射" hint="读取失败期间，Linux 路径链接继续由 Paseo 自己处理。" />
          <SettingsAction label="重新读取" actionLabel="重试" onPress={() => { void settings.reload(); }} />
          {settings.status === "invalid" && (
            <SettingsAction label="恢复默认映射" hint="清空所有映射（默认不拦截 Linux 路径）" actionLabel="恢复默认" onPress={() => { void settings.reset(); }} />
          )}
        </SettingsCard>
      </SettingsSection>
    );
  }

  const update = (key: number, field: keyof PathMapping, value: string) => {
    setFeedback({ kind: "none" });
    setRows((current) => current.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  };
  const save = async () => {
    const result = validateMappingRows(rows);
    if ("errors" in result) {
      setErrors(result.errors);
      setFeedback({ kind: "validation" });
      return;
    }
    setErrors([]);
    setFeedback({ kind: "none" });
    const saved = await settings.save({ mappings: result.mappings }, settings.revision);
    // Do not read settings.saveError from this stale pre-save closure: the host
    // publishes any real saveError on the next render snapshot. Derive the hint
    // from the latest snapshot during render so real host errors always win.
    setFeedback(saved ? { kind: "saved" } : { kind: "failed" });
  };
  // Host saveError is external text (may carry paths/credentials): funnel it
  // through the shared authority at render. Local validation/conflict prose is
  // this plugin's own fixed Chinese and stays untouched.
  const safeSaveError = settings.saveError ? sanitizeUiError(settings.saveError) : undefined;
  const saveHint =
    feedback.kind === "validation" ? "有映射需要修改，未保存。"
    : feedback.kind === "saved" ? "已保存，立即生效。"
    : feedback.kind === "failed" ? (safeSaveError || "未保存：设置已在别处修改，请重新读取后再试。")
    : safeSaveError || undefined;

  return (
    <SettingsSection title="Linux 路径映射">
      <SettingsCard>
        <SettingsRow
          label="说明"
          hint="在 Windows 桌面端点击 Linux 绝对路径链接（如 /e/work/a.md）时，按最长匹配的前缀换算成本机路径，再用系统默认程序打开。没有匹配的 Linux 路径保持 Paseo 原来的打开方式。若映射后或带盘符的路径在本机不存在，普通点击会自动交还给 Paseo 打开或下载。"
        />
      </SettingsCard>
      {rows.map((row, index) => (
        <SettingsCard key={row.key}>
          <SettingsInput
            label={`Linux 路径 ${index + 1}`}
            placeholder="/e/"
            initialValue={row.linux}
            error={errors[index]?.linux ?? null}
            onChangeText={(text) => update(row.key, "linux", text)}
            disabled={settings.saving}
          />
          <SettingsInput
            label="对应的 Windows 路径"
            placeholder="E:\"
            initialValue={row.windows}
            error={errors[index]?.windows ?? null}
            onChangeText={(text) => update(row.key, "windows", text)}
            disabled={settings.saving}
          />
          <SettingsAction
            label="删除这条映射"
            actionLabel="删除"
            onPress={() => {
              setFeedback({ kind: "none" });
              setErrors([]);
              setRows((current) => current.filter((item) => item.key !== row.key));
            }}
            disabled={settings.saving}
          />
        </SettingsCard>
      ))}
      <SettingsCard>
        <SettingsAction
          label="添加映射"
          hint={rows.length >= MAX_PATH_MAPPINGS ? `最多 ${MAX_PATH_MAPPINGS} 条` : undefined}
          actionLabel="添加"
          onPress={() => setRows((current) => [...current, ...toRows([{ linux: "", windows: "" }])])}
          disabled={settings.saving || rows.length >= MAX_PATH_MAPPINGS}
        />
        <SettingsAction
          label="保存映射"
          hint={saveHint}
          actionLabel={settings.saving ? "正在保存…" : "保存"}
          onPress={() => { void save(); }}
          disabled={settings.saving}
        />
        <SettingsAction
          label="恢复默认映射"
          hint="清空所有映射（默认不拦截 Linux 路径）"
          actionLabel="恢复默认"
          onPress={() => { setFeedback({ kind: "none" }); void settings.reset(); }}
          disabled={settings.saving}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
