import { stat } from "node:fs/promises";
import { win32 } from "node:path";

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

export async function probeLocalPath({ path }: { path: string }) {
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
  return {
    exists: true as const,
    path: normalized,
    directory: info.isDirectory() ? normalized : win32.dirname(normalized),
    kind: info.isDirectory() ? ("directory" as const) : ("file" as const),
  };
}

export async function inspectLocalPath({ path }: { path: string }) {
  const resolved = await probeLocalPath({ path });
  if (!resolved.exists) {
    throw new Error(`目录或文件不存在，或无法访问（${resolved.code}）：${resolved.path}`);
  }
  return {
    path: resolved.path,
    directory: resolved.directory,
    kind: resolved.kind,
  };
}
