import { spawn } from "node:child_process";
import { win32 } from "node:path";
import { captureTarget, type CaptureDeps } from "./local-path.ts";
import {
  OPEN_NEEDS_CONFIRM,
  OPEN_REFRESH_REQUIRED,
  OPEN_TARGET_CHANGED,
  formatTargetLines,
  sameWindowsTargetPath,
} from "../shared/target-display.ts";

const SYSTEM_ROOT = process.env.SystemRoot ?? process.env.windir ?? "C:\\Windows";
const RUNDLL32 = win32.join(SYSTEM_ROOT, "System32", "rundll32.exe");
const EXPLORER = win32.join(SYSTEM_ROOT, "explorer.exe");

export type OpenDeps = {
  launch: (path: string, kind: "file" | "directory") => Promise<void>;
  /** Injectable realpath.native for deterministic tests; production uses Node's native one. */
  realpathNative?: (path: string) => Promise<string>;
  /** R139 / C2 bounded-probe seams shared with captureTarget; production leaves them unset. */
  stat?: CaptureDeps["stat"];
  probe?: CaptureDeps["probe"];
  timeoutMs?: CaptureDeps["timeoutMs"];
  maxConcurrency?: CaptureDeps["maxConcurrency"];
};

export type OpenLocalPathInput = {
  path: string;
  confirmedTarget?: string;
  /** Legacy field recognised only to tell old clients to refresh the UI; never authorizes an open. */
  confirmed?: boolean;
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

/**
 * Stateless open: re-resolve and re-classify every call through the same bounded,
 * single-flight, helper-isolated fs probe as resolve. A timed-out stat/realpath
 * rejects before launch. Direct targets open immediately (no size/mtime checks).
 * Confirm targets require confirmedTarget to equal the fresh actual target under
 * Windows path rules; only fresh.path launches.
 */
export async function openLocalPathWithDeps(input: OpenLocalPathInput, deps: OpenDeps) {
  const fresh = await captureTarget({ path: input.path }, {
    ...(deps.realpathNative ? { realpathNative: deps.realpathNative } : {}),
    ...(deps.stat ? { stat: deps.stat } : {}),
    ...(deps.probe ? { probe: deps.probe } : {}),
    ...(deps.timeoutMs !== undefined ? { timeoutMs: deps.timeoutMs } : {}),
    ...(deps.maxConcurrency !== undefined ? { maxConcurrency: deps.maxConcurrency } : {}),
  });
  if (!fresh.exists) throw new Error(`目录或文件不存在，或无法访问（${fresh.code}）：${fresh.path}`);
  if (fresh.decision === "direct") {
    await deps.launch(fresh.path, fresh.kind);
    return { path: fresh.path, kind: fresh.kind };
  }
  if (typeof input.confirmedTarget !== "string" || input.confirmedTarget.trim().length === 0) {
    if (input.confirmed === true) throw new Error(OPEN_REFRESH_REQUIRED);
    throw new Error(`${OPEN_NEEDS_CONFIRM}：\n${formatTargetLines(fresh.path, fresh.realPath)}`);
  }
  const expected = fresh.realPath ?? fresh.path;
  if (!sameWindowsTargetPath(input.confirmedTarget, expected)) throw new Error(OPEN_TARGET_CHANGED);
  await deps.launch(fresh.path, fresh.kind);
  return { path: fresh.path, kind: fresh.kind };
}

/** RPC handler: open the path the way a double click in Explorer would. */
export async function openLocalPath(input: OpenLocalPathInput) {
  return openLocalPathWithDeps(input, { launch: launchWithShell });
}
