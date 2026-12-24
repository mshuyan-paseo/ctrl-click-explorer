/** Pure target presentation and Windows path comparison shared by client and server. Server policy lives in server/target-policy.ts. */
export const TARGET_REASONS = ["directory", "extensionless", "known-inert", "legacy-office-exempt", "not-known-inert", "canonical-unresolved"] as const;
export type TargetReason = (typeof TARGET_REASONS)[number];
export type TargetDecision = "direct" | "confirm";

export const CONFIRM_PROMPT_TITLE = "将用系统默认程序打开此文件：";
export const CONFIRM_PROMPT_WARNING = "该类型可能会执行代码";
export const OPEN_NEEDS_CONFIRM = "打开此文件需要先在界面中确认";
export const OPEN_REFRESH_REQUIRED = "插件已更新，请刷新界面后重试（未打开文件）。";
export const OPEN_TARGET_CHANGED = "目标已变化，请重新点击";
export const INVALID_TARGET_RESPONSE = "插件返回的目标信息不完整，请刷新界面后重试（未打开文件）。";

/** Fold only ASCII A-Z. NTFS does not equate Unicode lookalikes such as Kelvin sign K or Angstrom sign Å with ASCII/other letters. */
function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32));
}

/** Normalize a Windows path for comparison only (never opening): extended prefix, separators, dots, trailing separators, ASCII case. */
function canonicalWindowsPathForCompare(input: string): string {
  let value = String(input).replace(/\//g, "\\");
  if (asciiLower(value.slice(0, 8)) === "\\\\?\\unc\\") value = `\\\\${value.slice(8)}`;
  else if (value.startsWith("\\\\?\\")) value = value.slice(4);
  let prefix = "";
  let rest = value;
  if (value.startsWith("\\\\")) {
    const unc = /^\\\\([^\\]+)\\([^\\]+)(.*)$/.exec(value);
    if (unc) { prefix = `\\\\${unc[1]}\\${unc[2]}`; rest = unc[3] ?? ""; } else { prefix = "\\\\"; rest = value.slice(2); }
  } else {
    const drive = /^([a-zA-Z]:)(.*)$/.exec(value);
    if (drive) { prefix = drive[1]!.toUpperCase(); rest = drive[2] ?? ""; } else if (value.startsWith("\\")) { prefix = "\\"; rest = value.slice(1); }
  }
  const segments: string[] = [];
  for (const segment of rest.split("\\")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") { segments.pop(); continue; }
    segments.push(segment);
  }
  return asciiLower(`${prefix}\\${segments.join("\\")}`);
}

/** True when two Windows spellings denote the same target for confirmation purposes. */
export function sameWindowsTargetPath(a: string, b: string): boolean {
  return canonicalWindowsPathForCompare(a) === canonicalWindowsPathForCompare(b);
}

/** Literal opened path first; append the canonical file only when it denotes a different target. */
export function formatTargetLines(literalPath: string, realPath?: string | null): string {
  if (typeof realPath === "string" && realPath.length > 0 && !sameWindowsTargetPath(literalPath, realPath)) return `${literalPath}\n（实际文件：${realPath}）`;
  return literalPath;
}

/** The single confirmation message shared by client prompts and server guidance. */
export function formatConsentPrompt(target: { path: string; realPath?: string | null }): string {
  return `${CONFIRM_PROMPT_TITLE}\n${formatTargetLines(target.path, target.realPath)}\n${CONFIRM_PROMPT_WARNING}`;
}
