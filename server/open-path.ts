import { spawn } from "node:child_process";
import { win32 } from "node:path";
import { probeLocalPath } from "./local-path.ts";
import { formatExecutableTarget, isExecutablePath } from "../shared/executable.ts";

const SYSTEM_ROOT = process.env.SystemRoot ?? process.env.windir ?? "C:\\Windows";
const RUNDLL32 = win32.join(SYSTEM_ROOT, "System32", "rundll32.exe");
const EXPLORER = win32.join(SYSTEM_ROOT, "explorer.exe");

export type OpenDeps = {
  launch: (path: string, kind: "file" | "directory") => Promise<void>;
  /** Injectable realpath.native for deterministic tests; production uses Node's native one. */
  realpathNative?: (path: string) => Promise<string>;
};

/** Start a detached launcher and resolve as soon as the process is created. */
function spawnDetached(executable: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    // No windowsHide/CREATE_NO_WINDOW here: for a folder target explorer.exe *is*
    // the UI, and suppressing its window makes the click look like a no-op.
    const child = spawn(executable, args, { stdio: "ignore", detached: true });
    child.once("error", reject);
    child.once("spawn", () => { child.unref(); resolve(); });
  });
}

const viaExplorer = (path: string) => [EXPLORER, [path]] as const;
const viaFileProtocolHandler = (path: string) => [RUNDLL32, ["url.dll,FileProtocolHandler", path]] as const;

/**
 * Files go through explorer.exe: it is the only entry point that reliably
 * honours the per-user "always open with" choice (HKCU\...\FileExts\<ext>\
 * UserChoice), which is how .md stays wired to Typora. Plain ShellExecute -
 * rundll32, cmd start, Start-Process - resolves from HKCR instead and forgets
 * that choice for some types.
 *
 * Folders only need a window, and "rundll32 url.dll,FileProtocolHandler" opens
 * them noticeably faster because Explorer does not have to start first. Types
 * with no handler still raise the Windows "how do you want to open this file?"
 * picker on either path.
 */
async function launchWithShell(path: string, kind: "file" | "directory"): Promise<void> {
  const [primaryExe, primaryArgs] = kind === "directory" ? viaFileProtocolHandler(path) : viaExplorer(path);
  const [fallbackExe, fallbackArgs] = kind === "directory" ? viaExplorer(path) : viaFileProtocolHandler(path);
  try {
    await spawnDetached(primaryExe, [...primaryArgs]);
  } catch (error) {
    try {
      await spawnDetached(fallbackExe, [...fallbackArgs]);
    } catch {
      throw new Error(`无法调用系统打开方式：${(error as Error).message}`);
    }
  }
}

/** Same work as openLocalPath with the launcher injected, so tests stay hermetic. */
export async function openLocalPathWithDeps({ path, confirmed }: { path: string; confirmed?: boolean }, deps: OpenDeps) {
  // Reuse the resolve checks so missing or unreadable paths fail before we shell out.
  // 224-B CCE-01: the server independently recomputes the executable judgement from the
  // literal path AND realpath.native on every open; a client-supplied flag is never trusted.
  const resolved = await probeLocalPath({ path }, { realpathNative: deps.realpathNative });
  if (!resolved.exists) {
    throw new Error(`目录或文件不存在，或无法访问（${resolved.code}）：${resolved.path}`);
  }
  // The client asks the user before opening a code-executing file; this check mirrors that UI
  // contract on the RPC boundary (the flag must be present). `confirmed` is a client-side
  // anti-misclick marker, not an authentication boundary: a direct RPC caller can set it itself.
  const executable =
    resolved.kind === "file" &&
    (resolved.executable || isExecutablePath(resolved.path) || isExecutablePath(path));
  if (executable && confirmed !== true) {
    // 228-B / CCE-F2: name the literal path actually opened first; when the real
    // target differs after normalization (8.3 alias or symlink) show it too so the
    // refusal is as transparent as the client confirmation.
    throw new Error(`打开可执行文件需要先在界面中确认：${formatExecutableTarget(resolved.path, resolved.realPath)}`);
  }
  await deps.launch(resolved.path, resolved.kind);
  return { path: resolved.path, kind: resolved.kind };
}

/** RPC handler: open the path the way a double click in Explorer would. */
export async function openLocalPath(input: { path: string; confirmed?: boolean }) {
  return openLocalPathWithDeps(input, { launch: launchWithShell });
}
