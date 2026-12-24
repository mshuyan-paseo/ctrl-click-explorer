import { realpath } from "node:fs";
import { stat } from "node:fs/promises";
import { win32 } from "node:path";
import { classifyTarget, type TargetDecision, type TargetReason } from "./target-policy.ts";

/**
 * Unified ADS contract (A3-4.1), enforced independently of the client: the
 * resolve/open RPCs accept arbitrary strings, so any colon after the drive
 * prefix (`::$DATA`, `::$INDEX_ALLOCATION`, any `:stream`) is rejected before
 * and after normalization. Numeric line references are the shared parser's job
 * and never reach this boundary; a second colon here is always a stream suffix.
 */
function rejectStreamSuffix(path: string): void {
  if (path.slice(2).includes(":")) {
    throw new Error(`路径盘符之后不得包含冒号（疑似 NTFS ADS 流后缀），已拒绝：${path}`);
  }
}

/**
 * Win32 resolves a component ending in dots or spaces by dropping them
 * (`setup.exe.` -> `setup.exe`), so `stat` and `explorer.exe` can hit a
 * different file than the one the link showed. Reject every such component at
 * the server boundary as well, independently of the shared parser.
 */
function rejectTrailingDotOrSpace(path: string): void {
  if (path.split(/[\\/]/).some((segment) => segment.length > 0 && /[. ]$/.test(segment))) {
    throw new Error(`路径段不得以点号或空格结尾（Windows 会静默去掉它们），已拒绝：${path}`);
  }
}

function normalizeAndValidatePath(path: string): string {
  if (process.platform !== "win32") throw new Error("仅支持 Windows 本地路径。");
  // The client has decoded the link already. Do not decode real filename twice.
  if (!/^[a-z]:[\\/]/i.test(path) || /[\x00-\x1f]/.test(path)) throw new Error("需要 Windows 盘符开头的本地绝对路径。");
  rejectStreamSuffix(path);
  const normalized = win32.normalize(path);
  rejectStreamSuffix(normalized);
  rejectTrailingDotOrSpace(normalized);
  return normalized;
}

/** Trailing separators on a file path are decoration for Win32; every comparison and open uses this clean literal path. */
function stripTrailingSeparators(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  return /^[a-zA-Z]:$/.test(trimmed) ? `${trimmed}\\` : trimmed;
}

export interface CaptureDeps {
  /** Injectable realpath.native implementation for deterministic tests; defaults to Node's native one. */
  realpathNative?: (path: string) => Promise<string>;
}

export type MissingTarget = { exists: false; path: string; code: string };
export type ResolvedTarget = {
  exists: true;
  path: string;
  directory: string;
  kind: "directory" | "file";
  realPath: string | null;
  decision: TargetDecision;
  reason: TargetReason;
};

function nativeRealpath(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    realpath.native(path, (error, resolved) => {
      if (error) reject(error);
      else resolve(resolved);
    });
  });
}

/** `realpath.native` may return an extended-length path; strip it only for display/comparison, never for opening. */
function displayRealPath(path: string): string {
  if (path.startsWith("\\\\?\\UNC\\")) return `\\\\${path.slice(8)}`;
  if (path.startsWith("\\\\?\\")) return path.slice(4);
  return path;
}

/**
 * The single server-side target resolution: one stat, one optional realpath.native
 * for files, then the single classifyTarget decision. No retries, no stability
 * window, no size/mtime comparison: files being written resolve normally.
 */
export async function captureTarget({ path }: { path: string }, deps: CaptureDeps = {}): Promise<MissingTarget | ResolvedTarget> {
  const normalized = normalizeAndValidatePath(path);
  const openPath = stripTrailingSeparators(normalized);
  let info;
  try {
    info = await stat(openPath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return { exists: false, path: openPath, code };
    const reason = (error as Error | undefined)?.message;
    const detail = code ?? reason ?? "未知错误";
    throw new Error(`目录或文件不存在，或无法访问（${detail}）：${openPath}`);
  }
  if (!info.isDirectory() && !info.isFile()) throw new Error("此路径不是普通文件或目录。");
  const kind = info.isDirectory() ? ("directory" as const) : ("file" as const);
  let realPath: string | null = null;
  if (kind === "file") {
    try {
      const resolved = await (deps.realpathNative ?? nativeRealpath)(openPath);
      if (typeof resolved === "string" && resolved.length > 0) realPath = displayRealPath(resolved);
    } catch {
      realPath = null;
    }
  }
  const { decision, reason } = classifyTarget({ kind, openPath, realPath });
  return {
    exists: true,
    path: openPath,
    directory: info.isDirectory() ? openPath : win32.dirname(openPath),
    kind,
    realPath,
    decision,
    reason,
  };
}
