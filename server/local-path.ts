import { stat } from "node:fs/promises";
import { win32 } from "node:path";

export async function inspectLocalPath({ path }: { path: string }) {
  if (process.platform !== "win32") throw new Error("仅支持 Windows 本地路径。");
  // The client has decoded the link already. Do not decode real filenames twice.
  if (!/^[a-z]:[\\/]/i.test(path) || /[\x00-\x1f]/.test(path)) throw new Error("需要 Windows 盘符开头的本地绝对路径。");
  const normalized = win32.normalize(path);
  let info;
  try { info = await stat(normalized); }
  catch (error) {
    // Keep the user-facing wording, but surface the OS reason so failures are diagnosable.
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    const reason = (error as Error | undefined)?.message;
    const detail = code ?? reason ?? "未知错误";
    throw new Error(`目录或文件不存在，或无法访问（${detail}）：${normalized}`);
  }
  if (!info.isDirectory() && !info.isFile()) throw new Error("此路径不是普通文件或目录。");
  return {
    path: normalized,
    directory: info.isDirectory() ? normalized : win32.dirname(normalized),
    kind: info.isDirectory() ? "directory" as const : "file" as const,
  };
}
