import { realpath } from "node:fs";
import { stat } from "node:fs/promises";
import { win32 } from "node:path";
import { isExecutablePath } from "../shared/executable.ts";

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

export interface ProbeLocalPathDeps {
  /** Injectable realpath.native implementation for deterministic tests; defaults to Node's native one. */
  realpathNative?: (path: string) => Promise<string>;
}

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

async function judgeExecutable(
  rawPath: string,
  normalized: string,
  deps: ProbeLocalPathDeps,
): Promise<{ executable: boolean; realPath: string | null }> {
  const literalExecutable = isExecutablePath(rawPath) || isExecutablePath(normalized);
  let realPath: string | null = null;
  try {
    const resolved = await (deps.realpathNative ?? nativeRealpath)(normalized);
    if (typeof resolved === "string" && resolved.length > 0) realPath = displayRealPath(resolved);
  } catch {
    realPath = null;
  }
  const realExecutable = realPath !== null && isExecutablePath(realPath);
  // If the real long name cannot be obtained, an 8.3 short-name alias (~digits) may hide an
  // executable/macro extension behind a harmless-looking literal one; require confirmation.
  // 228-B / CCE-F4: strip trailing separators/whitespace BEFORE taking the basename; otherwise
  // `MACRO-~1.DOC\` would be inspected with an empty/trailing-space component and slip through
  // exactly when realpath.native fails (EACCES etc.).
  const shortNameProbe = normalized.replace(/[\\/\s]+$/, "");
  const shortNameSuspicious = realPath === null && /~\d/.test(win32.basename(shortNameProbe));
  return { executable: literalExecutable || realExecutable || shortNameSuspicious, realPath };
}

export async function probeLocalPath({ path }: { path: string }, deps: ProbeLocalPathDeps = {}) {
  const normalized = normalizeAndValidatePath(path);
  let info;
  try {
    info = await stat(normalized);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return { exists: false as const, path: normalized, code };
    }
    const reason = (error as Error | undefined)?.message;
    const detail = code ?? reason ?? "未知错误";
    throw new Error(`目录或文件不存在，或无法访问（${detail}）：${normalized}`);
  }
  if (!info.isDirectory() && !info.isFile()) throw new Error("此路径不是普通文件或目录。");
  const kind = info.isDirectory() ? ("directory" as const) : ("file" as const);
  const executableJudgement =
    kind === "file" ? await judgeExecutable(path, normalized, deps) : { executable: false, realPath: null };
  return {
    exists: true as const,
    path: normalized,
    directory: info.isDirectory() ? normalized : win32.dirname(normalized),
    kind,
    // 224-B CCE-01: the returned/open path stays the literal normalized path (subst/mapped
    // drives/symlinks unchanged); `executable` is the authoritative guard judgement based on
    // BOTH literal and realpath.native names, and `realPath` is display-only (confirmation
    // and unconfirmed-RPC refusal transparency, plus normalized same-target comparison).
    executable: executableJudgement.executable,
    realPath: executableJudgement.realPath,
  };
}

export async function inspectLocalPath({ path }: { path: string }, deps: ProbeLocalPathDeps = {}) {
  const resolved = await probeLocalPath({ path }, deps);
  if (!resolved.exists) {
    throw new Error(`目录或文件不存在，或无法访问（${resolved.code}）：${resolved.path}`);
  }
  return {
    path: resolved.path,
    directory: resolved.directory,
    kind: resolved.kind,
  };
}
