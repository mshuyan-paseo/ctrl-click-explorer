import type { DomClickEvent, DomDocument, DomElement } from "./dom.ts";
import { parseLinkTarget } from "../shared/local-path.ts";
import type { PathMapping } from "../shared/path-mapping.ts";

export type ResolvedPath =
  | { exists: true; path: string; directory: string; kind: "directory" | "file" }
  | { exists: false; path: string; code: string };
type AskOptions = { kind?: "question" | "warning" | "error"; title?: string; okLabel?: string; cancelLabel?: string };
export type DesktopBridge = {
  platform: string;
  invoke?: (command: string) => Promise<unknown>;
  editor?: {
    listTargets(): Promise<{ id: string; kind: string }[]>;
    openTarget(input: { editorId: string; workspacePath: string; filePath?: string }): Promise<void>;
  };
  dialog?: { ask(message: string, options?: AskOptions): Promise<boolean> };
};

export type ClickExplorerActions = {
  /** Only the installation on this desktop machine may intercept local links. */
  getDaemonIdentity?: () => Promise<{ serverId: string }>;
  /** Open the path the way a double click does: through its registered default application. */
  openPath: (path: string) => Promise<unknown>;
  /** Locate the path in the file manager (Ctrl+click). */
  resolvePath: (path: string) => Promise<ResolvedPath>;
  /** Follow this daemon's Linux-to-Windows path mappings; returns a stop function. */
  watchMappings?: (onChange: (mappings: PathMapping[]) => void) => () => void;
  /** Register UI that only makes sense on the desktop's own daemon; returns a cleanup. */
  registerLocalUi?: () => () => void;
};

/** What the gesture needs from its host; the web layer supplies it from the DOM. */
export type Surface = {
  document: DomDocument;
  desktop: DesktopBridge | undefined;
  showError: (message: string) => void;
  confirm: (message: string) => Promise<boolean>;
  /** Hand a click back to the page so Paseo's own link handling runs. */
  replayClick: (anchor: DomElement) => void;
  /** Gives up on a stuck RPC so later clicks are not blocked forever. */
  timeoutMs?: number;
  /** Gives up on a stuck identity lookup; see `DEFAULT_IDENTITY_TIMEOUT_MS`. */
  identityTimeoutMs?: number;
  /** Delay before each retry of the identity lookup; see `DEFAULT_IDENTITY_RETRY_DELAYS_MS`. */
  identityRetryDelaysMs?: readonly number[];
  /** Waits between identity retries; injectable so tests never really sleep. */
  sleep?: (ms: number) => Promise<void>;
  /** Reports that the identity lookup was given up; defaults to `console.warn`. */
  warn?: (message: string) => void;
  /**
   * Selector for the rendered message area. Linux path mappings are only
   * applied to links inside it, so the app's own site-relative routes that
   * happen to start with a mapped prefix are never mistaken for local files.
   */
  messageLinkSelector?: string;
};

/** Upper bound for one click's resolve/open/reveal round trip. */
export const DEFAULT_ACTION_TIMEOUT_MS = 10_000;

/** Upper bound for one attempt to confirm the local daemon's identity. */
export const DEFAULT_IDENTITY_TIMEOUT_MS = 10_000;
/** Increasing delays before the identity retries; one first attempt plus one per entry. */
export const DEFAULT_IDENTITY_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 5000];

/**
 * Paseo marks every rendered chat row container with `data-message-id` (all
 * three row render paths in the 0.20.3 renderer set it). That attribute is
 * this plugin's only dependency for locating the message area.
 * `data-message-text` is only ever queried by the host, never assigned, so
 * selecting on it would be a phantom dependency.
 */
export const DEFAULT_MESSAGE_LINK_SELECTOR = '[data-message-id]';

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Extensions that execute code when the default handler opens them. Kept as a
 * conservative list in four groups so it stays easy to audit:
 * - Windows programs, scripts and shell commands: exe, bat, cmd, com, cpl,
 *   hta, js, jse, lnk, msc, msi, msp, pif, ps1, psm1, reg, scr, scf, url,
 *   vbe, vbs, wsb, wsf, wsh.
 * - Interpreter scripts that an installed runtime registers to run on a
 *   double-click: jar, py, pyw, pyz.
 * - Installers and packages that run when opened: appinstaller, appref-ms,
 *   application (ClickOnce), appx, appxbundle, msix, msixbundle.
 * - Office documents that may carry VBA macros and run them when opened: docm,
 *   dotm, xlsm, xltm, xlam, pptm, potm, ppam, sldm, xlsb. Plain doc/docx/xls/
 *   xlsx/ppt/pptx are deliberately absent: they cannot carry macros and would
 *   only add a confirmation to everyday documents.
 */
const EXECUTABLE_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".com", ".cpl", ".hta", ".js", ".jse", ".lnk", ".msc", ".msi", ".msp",
  ".pif", ".ps1", ".psm1", ".reg", ".scr", ".scf", ".url", ".vbe", ".vbs", ".wsb", ".wsf", ".wsh",
  ".jar", ".py", ".pyw", ".pyz",
  ".appinstaller", ".appref-ms", ".application", ".appx", ".appxbundle", ".msix", ".msixbundle",
  ".docm", ".dotm", ".xlsm", ".xltm", ".xlam", ".pptm", ".potm", ".ppam", ".sldm", ".xlsb",
]);

export function isExecutablePath(path: string): boolean {
  // Win32 silently drops trailing dots and spaces from a path component, so
  // `setup.exe.` opens `setup.exe`. Strip them before reading the extension,
  // otherwise the confirmation guard would never see the executable.
  const name = path.slice(path.lastIndexOf("\\") + 1).replace(/[. ]+$/, "");
  const dot = name.lastIndexOf(".");
  return dot > 0 && EXECUTABLE_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

/** A link inside the rendered message area is content from a conversation, not app navigation. */
export function isMessageLink(anchor: DomElement, selector: string = DEFAULT_MESSAGE_LINK_SELECTOR): boolean {
  return Boolean(anchor.closest?.(selector));
}

export type IdentityOptions = {
  invoke: (command: string) => Promise<unknown>;
  getDaemonIdentity: () => Promise<{ serverId: string }>;
  timeoutMs: number;
  retryDelaysMs: readonly number[];
  sleep: (ms: number) => Promise<void>;
  /** Stops retrying; a lookup that settles afterwards is ignored. */
  isCancelled: () => boolean;
};

function serverIdOf(value: unknown): string | null {
  const id = value && typeof value === "object" && "serverId" in value ? value.serverId : null;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

/**
 * Outcome of the local-identity confirmation:
 * - `match`: both ids are known and equal; this installation may mount.
 * - `mismatch`: both ids are known and different; this installation belongs
 *   to a remote host. That is the normal multi-host case, not a failure.
 * - `query-failed`: the bounded lookups never yielded both ids (or the
 *   plugin was unloaded while they were in flight).
 */
export type IdentityConfirmation = "match" | "mismatch" | "query-failed";

/**
 * Confirms that this installation's daemon is the desktop's own daemon.
 *
 * Both ids can be missing while the daemon is still starting, and either
 * lookup can hang. Every attempt is bounded by `timeoutMs` and repeated after
 * each delay in `retryDelaysMs`. Once both ids are known the answer is
 * final: equal ids match, different ids mean this installation belongs to a
 * remote host and must never mount. Returns `query-failed` when the lookups
 * never yielded both ids within the bounded attempts.
 */
export async function confirmLocalIdentity(options: IdentityOptions): Promise<IdentityConfirmation> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const [native, installation] = await withTimeout(
        Promise.all([options.invoke("desktop_daemon_status"), options.getDaemonIdentity()]),
        options.timeoutMs,
        "identity lookup timed out",
      );
      if (options.isCancelled()) return "query-failed";
      const localId = serverIdOf(native);
      const installationId = serverIdOf(installation);
      if (localId && installationId) return localId === installationId ? "match" : "mismatch";
    } catch {
      // A hanging or failing lookup is indistinguishable from "not ready yet".
    }
    if (options.isCancelled()) return "query-failed";
    if (attempt >= options.retryDelaysMs.length) {
      return "query-failed";
    }
    await options.sleep(options.retryDelaysMs[attempt]!);
  }
}

/**
 * Desktop-only integration: web/mobile clients without the desktop bridge never
 * register a handler. The surface is injected, so this file has no DOM globals.
 */
export function installClickExplorer(actions: ClickExplorerActions, surface: Surface | undefined): () => void {
  if (!surface?.desktop || surface.desktop.platform !== "win32") return () => {};
  const { document: doc, desktop, showError, confirm, replayClick } = surface;
  let active = true;
  let busy = false;
  /** The link whose open is in flight; a repeat click on it is a double click. */
  let inFlight: DomElement | null = null;
  let listening = false;
  let mappings: readonly PathMapping[] = [];
  const stops: (() => void)[] = [];
  const timeoutMs = surface.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
  const messageLinkSelector = surface.messageLinkSelector ?? DEFAULT_MESSAGE_LINK_SELECTOR;
  const timeoutMessage = () => `操作超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应）`;
  /** One backend RPC is bounded; a human confirmation is deliberately not. */
  const timed = <T>(work: Promise<T>): Promise<T> => withTimeout(work, timeoutMs, timeoutMessage());

  /**
   * One click's work. Timing out or unloading only stops the waiting; the
   * underlying calls keep running. A voided operation is therefore checked
   * after every `await`, so a late answer never opens, reveals or replays.
   */
  type Operation = { live: boolean };
  const isLive = (operation: Operation) => operation.live && active;

  const reveal = async (operation: Operation, resolved: ResolvedPath) => {
    if (!resolved.exists) return;
    const editor = desktop.editor;
    if (!editor) throw new Error("当前桌面端没有可用的文件管理器。");
    const targets = await timed(editor.listTargets());
    const target = targets.find((item) => item.kind === "file-manager");
    if (!isLive(operation)) return;
    if (!target) throw new Error("当前桌面端没有可用的文件管理器。");
    await timed(editor.openTarget({
      editorId: target.id,
      workspacePath: resolved.directory,
      ...(resolved.kind === "file" ? { filePath: resolved.path } : {}),
    }));
  };

  const open = async (
    operation: Operation,
    event: DomClickEvent,
    anchor: DomElement,
    path: string,
    linuxPath: string | null,
  ) => {
    const resolved = await timed(actions.resolvePath(path));
    if (!isLive(operation)) return;
    if (!resolved.exists) {
      if (!event.ctrlKey) {
        // currentTarget is null once dispatch ends, so replay the captured anchor.
        replayClick(anchor);
        return;
      }
      const origin = linuxPath ? `\n\n链接中的 Linux 路径 ${linuxPath} 按“Linux 路径映射”设置换算为 ${resolved.path}；如果本机位置不同，请在设置中调整映射。` : "";
      showError(`无法在文件管理器中定位\n目录或文件不存在，或无法访问（${resolved.code}）：${resolved.path}${origin}`);
      return;
    }
    if (event.ctrlKey) {
      await reveal(operation, resolved);
      return;
    }
    // The confirmation is not a backend RPC: a user may need more than the RPC
    // timeout to read it, and timing it out would discard a valid "yes".
    if (isExecutablePath(resolved.path) && !(await confirm(`将用系统默认程序打开可执行文件：\n${resolved.path}`))) return;
    if (!isLive(operation)) return;
    await timed(actions.openPath(resolved.path));
  };

  const click = (event: DomClickEvent) => {
    if (!event.isTrusted || event.button !== 0 || event.altKey || event.metaKey || event.shiftKey) return;
    const anchor = (event.target as DomElement | null | undefined)?.closest?.("a[href]") ?? null;
    // Linux mappings only translate conversation content. A site-relative
    // link elsewhere in the app may start with the same prefix and must stay
    // with the app's own routing; drive and file:/// links work everywhere.
    const target = anchor && parseLinkTarget(
      anchor.getAttribute("href") ?? "",
      isMessageLink(anchor, messageLinkSelector) ? mappings : [],
    );
    if (!anchor || !target) return;
    if (busy) {
      // Swallow only a repeat click on the link still opening (a double click).
      // A different link is left to Paseo instead of being dropped silently.
      if (anchor === inFlight) { event.preventDefault(); event.stopImmediatePropagation(); }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    busy = true;
    inFlight = anchor;
    const operation: Operation = { live: true };
    void (async () => {
      try {
        // Every backend call above is individually bounded; the human
        // confirmation in `open` intentionally is not.
        await open(operation, event, anchor, target.path, target.linuxPath);
      } catch (error) {
        // The wait is over: whatever this operation still returns is ignored.
        operation.live = false;
        if (!active) return;
        const reason = error instanceof Error ? error.message : String(error);
        const origin = target.linuxPath ? `\n\n链接中的 Linux 路径 ${target.linuxPath} 按“Linux 路径映射”设置换算为 ${target.path}；如果本机位置不同，请在设置中调整映射。` : "";
        showError(`无法用系统默认程序打开\n${reason}${origin}`);
      } finally { busy = false; inFlight = null; }
    })();
  };
  const mount = () => {
    if (!active || listening) return;
    doc.addEventListener("click", click, true);
    listening = true;
    if (actions.watchMappings) stops.push(actions.watchMappings((next) => { mappings = next; }));
    if (actions.registerLocalUi) stops.push(actions.registerLocalUi());
  };
  if (actions.getDaemonIdentity) {
    // Every connected daemon can contribute this plugin. A renderer-global click
    // listener must belong to the desktop's daemon, never whichever host loads first.
    if (desktop.invoke) {
      const warn = surface.warn ?? ((message: string) => console.warn(message));
      void confirmLocalIdentity({
        invoke: desktop.invoke,
        getDaemonIdentity: actions.getDaemonIdentity,
        timeoutMs: surface.identityTimeoutMs ?? DEFAULT_IDENTITY_TIMEOUT_MS,
        retryDelaysMs: surface.identityRetryDelaysMs ?? DEFAULT_IDENTITY_RETRY_DELAYS_MS,
        sleep: surface.sleep ?? defaultSleep,
        isCancelled: () => !active,
      }).then((confirmation) => {
        if (confirmation === "match") {
          mount();
          return;
        }
        // A mismatch is the normal case for a remote host's installation:
        // keep native link handling silently. Only a failed lookup is worth
        // a warning, so a silent plugin can be told apart from a missing one.
        if (confirmation === "query-failed" && active) {
          warn("[ctrl-click-explorer] 未能确认本机宿主身份，已放弃接管本地文件链接；重新加载插件可重试。");
        }
      });
    }
  } else {
    mount();
  }
  return () => {
    active = false;
    if (listening) doc.removeEventListener("click", click, true);
    for (const stop of stops.splice(0)) stop();
  };
}
