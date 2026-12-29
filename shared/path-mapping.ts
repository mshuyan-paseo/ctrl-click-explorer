import { defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** A Linux directory prefix and the Windows directory that holds the same files. */
export type PathMapping = { linux: string; windows: string };

export const DEFAULT_PATH_MAPPINGS: readonly PathMapping[] = [];
export const MAX_PATH_MAPPINGS = 20;

const CONTROL = /[\x00-\x1f]/;
const WINDOWS_RESERVED = /[<>:"|?*]/;

/** "/e" or "/e/" -> "/e/". Returns an error message for anything else. */
export function normalizeLinuxPrefix(value: string): string | { error: string } {
  const text = value.trim();
  if (!text.startsWith("/") || text.startsWith("//")) return { error: "Linux 路径需以单个 / 开头，例如 /e/" };
  if (CONTROL.test(text) || text.includes("\\")) return { error: "Linux 路径不能包含控制字符或反斜杠" };
  const segments = text.split("/").filter(Boolean);
  if (!segments.length) return { error: "不能映射根目录 /" };
  if (segments.some((part) => part === "." || part === "..")) return { error: "Linux 路径不能包含 . 或 .." };
  return `/${segments.join("/")}/`;
}

/** "E:", "e:/", "E:\work" -> "E:\", "E:\work\". Returns an error message for anything else. */
export function normalizeWindowsPrefix(value: string): string | { error: string } {
  const text = value.trim().replace(/\//g, "\\");
  const match = /^([a-z]):(\\.*)?$/i.exec(text);
  if (!match || CONTROL.test(text)) return { error: "Windows 路径需以盘符开头，例如 E:\\" };
  const segments = (match[2] ?? "").split("\\").filter(Boolean);
  if (segments.some((part) => part === "." || part === ".." || WINDOWS_RESERVED.test(part))) {
    return { error: "Windows 路径包含无效的目录名" };
  }
  // Win32 silently drops a trailing dot or space from every component, so a
  // prefix saved with one would never match the path `parseLinkTarget` accepts
  // (local-path.ts rejects such links). Refuse it here instead of storing a
  // rule that can never hit. A bare drive root such as `C:\` has no segment
  // and stays valid.
  if (segments.some((part) => /[. ]$/.test(part))) {
    return { error: "Windows 目录名不能以点或空格结尾，系统会忽略它们，映射将无法命中" };
  }
  return `${match[1]!.toUpperCase()}:\\${segments.map((part) => `${part}\\`).join("")}`;
}

const mappingSchema = z.object({ linux: z.string(), windows: z.string() }).superRefine((value, ctx) => {
  const linux = normalizeLinuxPrefix(value.linux);
  const windows = normalizeWindowsPrefix(value.windows);
  if (typeof linux !== "string" || linux !== value.linux) {
    ctx.addIssue({ code: "custom", path: ["linux"], message: typeof linux === "string" ? "未规范化" : linux.error });
  }
  if (typeof windows !== "string" || windows !== value.windows) {
    ctx.addIssue({ code: "custom", path: ["windows"], message: typeof windows === "string" ? "未规范化" : windows.error });
  }
});

export const pathMappingSettings = defineSettings({
  id: "path-mappings",
  scope: "host",
  version: 1,
  schema: z.object({
    mappings: z
      .array(mappingSchema)
      .max(MAX_PATH_MAPPINGS)
      .default(() => DEFAULT_PATH_MAPPINGS.map((mapping) => ({ ...mapping }))),
  }),
});

export const pathMappingsWatch = defineSubscription({
  name: "path-mappings.watch",
  permissions: ["daemon.manage"],
  input: z.object({}),
  event: z.object({ mappings: z.array(z.object({ linux: z.string(), windows: z.string() })) }),
});

/**
 * Map an absolute Linux path through the longest matching prefix. Returns null
 * when no mapping applies, so the caller leaves the link to Paseo.
 */
export function mapLinuxPath(path: string, mappings: readonly PathMapping[]): string | null {
  if (!path.startsWith("/") || path.startsWith("//") || CONTROL.test(path) || path.includes("\\")) return null;
  const segments = path.split("/");
  if (segments.some((part) => part === "." || part === "..")) return null;
  const withSlash = path.endsWith("/") ? path : `${path}/`;
  let best: PathMapping | null = null;
  for (const mapping of mappings) {
    if (withSlash.startsWith(mapping.linux) && (!best || mapping.linux.length > best.linux.length)) best = mapping;
  }
  if (!best) return null;
  const rest = path.slice(Math.min(best.linux.length, path.length)).replace(/^\/+/, "");
  return `${best.windows}${rest.split("/").filter(Boolean).join("\\")}`;
}

export type MappingRowErrors = { linux?: string; windows?: string };

/** Validate every row; returns the normalized mappings or per-row errors. */
export function validateMappingRows(
  rows: readonly PathMapping[],
): { mappings: PathMapping[] } | { errors: MappingRowErrors[] } {
  const errors: MappingRowErrors[] = [];
  const mappings: PathMapping[] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const linux = normalizeLinuxPrefix(row.linux);
    const windows = normalizeWindowsPrefix(row.windows);
    const rowErrors: MappingRowErrors = {};
    if (typeof linux !== "string") rowErrors.linux = linux.error;
    else if (seen.has(linux)) rowErrors.linux = "这个 Linux 路径已经映射过";
    if (typeof windows !== "string") rowErrors.windows = windows.error;
    if (rowErrors.linux || rowErrors.windows) errors[index] = rowErrors;
    else {
      seen.add(linux as string);
      mappings.push({ linux: linux as string, windows: windows as string });
    }
  });
  return errors.length ? { errors } : { mappings };
}
