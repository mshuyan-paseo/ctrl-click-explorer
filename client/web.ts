/// <reference lib="dom" />
import { parseLinkTarget } from "../shared/local-path.ts";
import type { PathMapping } from "../shared/path-mapping.ts";

type ResolvedPath =
  | { exists: true; path: string; directory: string; kind: "directory" | "file" }
  | { exists: false; path: string; code: string };
type AskOptions = { kind?: "question" | "warning" | "error"; title?: string; okLabel?: string; cancelLabel?: string };
type DesktopBridge = {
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

type Surface = {
  document: Document;
  desktop: DesktopBridge | undefined;
  showError: (message: string) => void;
  confirm: (message: string) => Promise<boolean>;
  replayClick?: (anchor: Element) => void;
};

/** Extensions that execute code when the default handler opens them. */
const EXECUTABLE_EXTENSIONS = new Set([
  ".bat", ".cmd", ".com", ".cpl", ".exe", ".hta", ".jar", ".js", ".jse", ".lnk",
  ".msc", ".msi", ".msp", ".pif", ".ps1", ".psm1", ".reg", ".scr", ".url", ".vbe",
  ".vbs", ".wsf", ".wsh",
]);

export function isExecutablePath(path: string): boolean {
  const name = path.slice(path.lastIndexOf("\\") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 && EXECUTABLE_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

function defaultSurface(): Surface | undefined {
  if (typeof window === "undefined" || typeof document === "undefined") return undefined;
  const desktop = (window as unknown as { paseoDesktop?: DesktopBridge }).paseoDesktop;
  return {
    document,
    desktop,
    showError: (message) => window.alert(message),
    confirm: async (message) => {
      if (desktop?.dialog?.ask) {
        return desktop.dialog.ask(message, {
          kind: "warning",
          title: "用默认程序打开",
          okLabel: "打开",
          cancelLabel: "取消",
        });
      }
      return window.confirm(message);
    },
    replayClick: (anchor) => {
      if (!anchor.isConnected) return;
      anchor.dispatchEvent(new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: document.defaultView ?? undefined,
      }));
    },
  };
}

/** Desktop-only integration: web/mobile clients have no native desktop bridge. */
export function installClickExplorer(
  actions: ClickExplorerActions,
  surface: Surface | undefined = defaultSurface(),
): () => void {
  if (!surface?.desktop || surface.desktop.platform !== "win32") return () => {};
  const { document: doc, desktop, showError, confirm, replayClick } = surface;
  const fallbackReplayClick = (anchor: Element) => {
    if (!anchor.isConnected) return;
    anchor.dispatchEvent(new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: doc.defaultView ?? undefined,
    }));
  };
  const doReplayClick = replayClick ?? fallbackReplayClick;
  let active = true;
  let busy = false;
  let listening = false;
  let mappings: readonly PathMapping[] = [];
  const stops: (() => void)[] = [];

  const reveal = async (resolved: ResolvedPath) => {
    if (!resolved.exists) return;
    const editor = desktop.editor;
    if (!editor) throw new Error("当前桌面端没有可用的文件管理器。");
    const target = (await editor.listTargets()).find((item) => item.kind === "file-manager");
    if (!target) throw new Error("当前桌面端没有可用的文件管理器。");
    if (!active) return;
    await editor.openTarget({
      editorId: target.id,
      workspacePath: resolved.directory,
      ...(resolved.kind === "file" ? { filePath: resolved.path } : {}),
    });
  };

  const click = (event: MouseEvent) => {
    if (!event.isTrusted || event.button !== 0 || event.altKey || event.metaKey || event.shiftKey) return;
    const anchor = (event.target as Element | null)?.closest?.("a[href]") ?? null;
    const target = anchor && parseLinkTarget(anchor.getAttribute("href") ?? "", mappings);
    if (!anchor || !target) return;
    const { path, linuxPath } = target;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (busy) return;
    busy = true;
    void (async () => {
      try {
        const resolved = await actions.resolvePath(path);
        if (!resolved.exists) {
          if (!event.ctrlKey) {
            doReplayClick(anchor);
            return;
          }
          const origin = linuxPath ? `\n\n链接中的 Linux 路径 ${linuxPath} 按“Linux 路径映射”设置换算为 ${resolved.path}；如果本机位置不同，请在设置中调整映射。` : "";
          showError(`无法在文件管理器中定位\n目录或文件不存在，或无法访问（${resolved.code}）：${resolved.path}${origin}`);
          return;
        }
        if (event.ctrlKey) {
          await reveal(resolved);
          return;
        }
        if (isExecutablePath(resolved.path) && !(await confirm(`将用系统默认程序打开可执行文件：\n${resolved.path}`))) return;
        if (!active) return;
        await actions.openPath(resolved.path);
      } catch (error) {
        if (!active) return;
        const reason = error instanceof Error ? error.message : String(error);
        const origin = linuxPath ? `\n\n链接中的 Linux 路径 ${linuxPath} 按“Linux 路径映射”设置换算为 ${path}；如果本机位置不同，请在设置中调整映射。` : "";
        showError(`无法用系统默认程序打开\n${reason}${origin}`);
      } finally { busy = false; }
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
      void Promise.all([
        desktop.invoke("desktop_daemon_status"), actions.getDaemonIdentity(),
      ]).then(([native, installation]) => {
        const localId = native && typeof native === "object" && "serverId" in native
          ? native.serverId : null;
        if (typeof localId === "string" && localId.trim() && localId === installation.serverId)
          mount();
      }).catch(() => {
        // Keep native link handling when identity is unavailable; do not launch remotely.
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
