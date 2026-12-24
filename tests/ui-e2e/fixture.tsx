/**
 * Real-browser fixture for ctrl-click-explorer (dispatch 82-B2, G5).
 *
 * Mounts the plugin's REAL client entry (`index.client.ts` contribute) against a
 * faithful PluginClientContext double and the REAL `webSurface()` DOM layer:
 *  - the gesture listener is the production capture-phase document listener;
 *  - clicks are real trusted browser events (playwright), including Ctrl+click,
 *    right-click and synthetic dispatchEvent clicks;
 *  - the executable confirmation rides `window.paseoDesktop.dialog.ask`, rendered
 *    here as a real DOM modal with the host's okLabel/cancelLabel buttons;
 *  - the settings screen is the production `PathMappingSettings` rendered inside
 *    the faithful PageLayout scroll shell (host baseline Paseo 0.22.4; the
 *    double was first modelled on the 0.22.1 contract);
 *  - RPCs are recorded; resolvePath results are fixture-controlled so missing
 *    files and delays can be exercised without a daemon.
 *
 * The message area reproduces the host DOM contract the plugin depends on:
 * every chat row container carries `data-message-id`, markdown links are real
 * nested anchors; site-relative navigation links live OUTSIDE the message area.
 * A bubble-phase host click logger models Paseo's own link handling (records and
 * prevents navigation) so takeover/replay is observable.
 */
import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import contribute from "../../index.client.ts";
import { fixture, PageLayout, ToastHost } from "./host-dom.tsx";
import { openLocalPath } from "../../shared/open-path.ts";
import { resolveLocalPath } from "../../shared/resolve-path.ts";
import { desktopDiagnosticRpc } from "../../shared/diagnostic.ts";
import { pathMappingsWatch } from "../../shared/path-mapping.ts";

// ---------------------------------------------------------------------------
// Fixture controls beyond the shared host-dom state
// ---------------------------------------------------------------------------

type DialogRequest = { message: string; options?: { kind?: string; title?: string; okLabel?: string; cancelLabel?: string }; resolve: (ok: boolean) => void };

function makeEmitter() {
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    emit: () => { for (const listener of [...listeners]) listener(); },
  };
}

const controls = {
  opens: [] as { path: string; confirmedTarget?: string }[],
  reveals: [] as any[],
  diagnostics: [] as any[],
  resolveImpl: ((path: string) => any) | null,
  /** D144-N: optional openLocalPath failure injection (reject like the real RPC). */
  openImpl: ((path: string) => any) | null,
  resolveDelayMs: 0,
  dialog: null as DialogRequest | null,
  dialogEmitter: makeEmitter(),
  settingsOpen: false,
  uiEmitter: makeEmitter(),
  mappings: [] as { linux: string; windows: string }[],
};
Object.assign(fixture, controls);
const f = fixture as typeof fixture & typeof controls;

// ---------------------------------------------------------------------------
// Desktop bridge double: win32 identity + file-manager + real DOM dialog
// ---------------------------------------------------------------------------

(globalThis as any).window.paseoDesktop = {
  platform: "win32",
  invoke: async (command: string) => {
    if (command === "desktop_daemon_status") return { serverId: "local-desktop", status: "running", hostname: "TEST-PC" };
    return undefined;
  },
  editor: {
    listTargets: async () => [{ id: "explorer", kind: "file-manager" }],
    openTarget: async (input: any) => { f.reveals.push(input); },
  },
  dialog: {
    ask: (message: string, options?: DialogRequest["options"]) =>
      new Promise<boolean>((resolve) => {
        f.dialog = { message, options, resolve };
        f.dialogEmitter.emit();
      }),
  },
};

function answerDialog(ok: boolean) {
  const request = f.dialog;
  if (!request) return;
  f.dialog = null;
  f.dialogEmitter.emit();
  request.resolve(ok);
}

function DialogHost() {
  const dialog = useSyncExternalStore(f.dialogEmitter.subscribe, () => f.dialog);
  if (!dialog) return null;
  return (
    <div data-dialog-overlay style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
      <div role="dialog" aria-label={dialog.options?.title ?? "确认"} data-dialog-box
        style={{ width: 420, maxWidth: "90vw", backgroundColor: "#fff", borderRadius: 10, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ fontWeight: 700 }}>{dialog.options?.title ?? "确认"}</div>
        <div data-dialog-message style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{dialog.message}</div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" data-dialog-cancel onClick={() => answerDialog(false)} style={{ padding: "6px 16px" }}>
            {dialog.options?.cancelLabel ?? "取消"}
          </button>
          <button type="button" data-dialog-ok onClick={() => answerDialog(true)} style={{ padding: "6px 16px" }}>
            {dialog.options?.okLabel ?? "确定"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Faithful PluginClientContext double
// ---------------------------------------------------------------------------

function emitMappings(mappings: { linux: string; windows: string }[]) {
  f.mappings = mappings;
  for (const handler of fixture.subscriptionHandlers.get(pathMappingsWatch.name) ?? []) handler({ mappings });
}

const client = {
  rpc: async (contract: { name: string }, input: any) => {
    fixture.rpcCalls.push({ name: contract.name, input });
    if (contract.name === openLocalPath.name) {
      if (f.openImpl) await f.openImpl(input.path);
      f.opens.push(input.confirmedTarget !== undefined
        ? { path: input.path, confirmedTarget: input.confirmedTarget }
        : { path: input.path });
      return {};
    }
    if (contract.name === resolveLocalPath.name) {
      if (f.resolveDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, f.resolveDelayMs));
      if (f.resolveImpl) return f.resolveImpl(input.path);
      const directory = input.path.replace(/[\\/][^\\/]*$/, "");
      if (input.path === "C:\\work\\setup.exe") {
        return { exists: true, path: input.path, directory, kind: "file", realPath: input.path, decision: "confirm", reason: "not-known-inert" };
      }
      return { exists: true, path: input.path, directory, kind: "file", realPath: input.path, decision: "direct", reason: "known-inert" };
    }
    if (contract.name === desktopDiagnosticRpc.name) {
      f.diagnostics.push(input);
      return {};
    }
    const impl = fixture.rpcImpls.get(contract.name);
    if (impl) return impl(input);
    return {};
  },
  subscribe: (contract: { name: string }, _input: unknown, handler: (event: any) => void) => {
    let set = fixture.subscriptionHandlers.get(contract.name);
    if (!set) { set = new Set(); fixture.subscriptionHandlers.set(contract.name, set); }
    set.add(handler);
    const subscription = () => { set!.delete(handler); };
    (subscription as any).ready = Promise.resolve();
    return subscription;
  },
  addComposerPillItem: (item: { id: string; Component: any }) => {
    fixture.pills.set(item.id, item.Component);
    f.uiEmitter.emit();
    return () => { fixture.pills.delete(item.id); f.uiEmitter.emit(); };
  },
  addSettingsScreen: (item: { id: string; Component: any }) => {
    fixture.screens.set(item.id, item.Component);
    f.uiEmitter.emit();
    return () => { fixture.screens.delete(item.id); f.uiEmitter.emit(); };
  },
  paseo: {
    hosts: {
      list: async () => ({ self: { serverId: "local-desktop" }, hosts: [] }),
    },
  },
};

// Mount the REAL plugin contribution (identity match → capture listener + registrations).
const cleanup = contribute(client as any);
fixture.cleanup = cleanup;

// Settings saves broadcast through pathMappingsWatch exactly like the server subscription.
const pathMappingsStore = () => fixture.settingsStores.get("path-mappings");
fixture.settingsEmitter.subscribe(() => {
  const store = pathMappingsStore();
  if (store?.status === "ready" && store.values?.mappings) emitMappings(store.values.mappings);
});

fixture.openSettings = () => { f.settingsOpen = true; f.uiEmitter.emit(); };
fixture.closeSettings = () => { f.settingsOpen = false; f.uiEmitter.emit(); };
fixture.setResolve = (impl: ((path: string) => any) | null) => { f.resolveImpl = impl; };
fixture.setOpen = (impl: ((path: string) => any) | null) => { f.openImpl = impl; };
fixture.setResolveDelay = (ms: number) => { f.resolveDelayMs = ms; };
fixture.emitMappings = emitMappings;

// ---------------------------------------------------------------------------
// Host page: message area (data-message-id contract) + site navigation
// ---------------------------------------------------------------------------

const theme = {
  colors: {
    surface0: "#ffffff", surface1: "#f5f5f5", surface2: "#eeeeee",
    foreground: "#111111", foregroundMuted: "#666666", border: "#cccccc",
    statusDanger: "#c62828", statusWarning: "#b26a00", statusSuccess: "#2e7d32",
    accent: "#20744a", accentForeground: "#ffffff",
  },
  fontSize: { sm: 13, base: 14, lg: 18 },
};
const layout = { compact: false, platform: "web" };

function MessageArea() {
  return (
    <main data-host-messages style={{ maxWidth: 780, margin: "0 auto", padding: "24px 16px" }}>
      <article data-message-id="m1" style={{ background: "#fff", border: "1px solid #e0e0e0", borderRadius: 12, padding: 20, lineHeight: 1.8 }}>
        <p>报告链接：<a href="C:/work/报告 最终版.pdf">报告 最终版.pdf</a></p>
        <p>嵌套 Markdown：<strong><em><a href="file:///E:/workspace/demo/docs/api.md:1">api.md</a></em></strong></p>
        <p>可执行夹具：<a href="C:/work/setup.exe:12">setup.exe</a></p>
        <p>R83 边界夹具：<a href="C:/work/slides.pps">slides.pps</a> <a href="C:/work/K.exe">K.exe</a></p>
        <p>Linux 路径：<a href="/e/work/a.md">/e/work/a.md</a></p>
        <p>缺失文件：<a href="C:/work/missing.pdf">missing.pdf</a></p>
        <p>慢速文件：<a href="C:/work/slow.pdf">slow.pdf</a></p>
      </article>
      <article data-message-id="m2" style={{ background: "#fff", border: "1px solid #e0e0e0", borderRadius: 12, padding: 20, lineHeight: 1.8, marginTop: 16 }}>
        <p>另一个消息：<a href="C:/work/other.txt">other.txt</a></p>
      </article>
    </main>
  );
}

function SiteNav() {
  return (
    <nav data-host-nav style={{ padding: "12px 16px", borderBottom: "1px solid #ddd", display: "flex", gap: 16 }}>
      <a href="/e/work/a.md">站内路由（前缀恰似映射）</a>
      <a href="/settings">设置</a>
    </nav>
  );
}

function SettingsScreenHost() {
  useSyncExternalStore(f.uiEmitter.subscribe, () => f.settingsOpen);
  const Screen = fixture.screens.get("path-mappings");
  if (!f.settingsOpen || !Screen) return null;
  return (
    <div data-settings-shell style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", backgroundColor: "#fff", zIndex: 500 }}>
      <div style={{ padding: "8px 16px", borderBottom: "1px solid #ddd" }}>
        <button type="button" data-close-settings onClick={() => fixture.closeSettings()}>返回</button>
      </div>
      <PageLayout title="Linux 路径映射" testID="settings-detail-scroll-body">
        <Screen theme={theme} layout={layout} />
      </PageLayout>
    </div>
  );
}

function PillHost() {
  useSyncExternalStore(f.uiEmitter.subscribe, () => fixture.pills.size);
  return (
    <div data-composer-pills>
      {[...fixture.pills.entries()].map(([id, Component]) => <Component key={id} theme={theme} layout={layout} />)}
    </div>
  );
}

function App() {
  return (
    <div data-host-app style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SiteNav />
      <MessageArea />
      <PillHost />
      <SettingsScreenHost />
      <DialogHost />
      <ToastHost />
    </div>
  );
}

// Host's own bubble-phase link handling: records every click that reaches it and
// prevents real navigation (Paseo routes site links itself; local links that the
// plugin handed back would be opened/downloaded by the host).
document.addEventListener("click", (event) => {
  const target = event.target as Element | null;
  const anchor = target?.closest?.("a[href]") ?? null;
  if (!anchor) return;
  fixture.hostClicks.push({ href: anchor.getAttribute("href"), isTrusted: event.isTrusted, button: event.button });
  event.preventDefault();
}, false);

createRoot(document.getElementById("root")!).render(<App />);
fixture.mounted = true;
