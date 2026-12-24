import type { PluginClientContext } from "@getpaseo/plugin/client";
import { installClickExplorer } from "./client/gesture.ts";
import { webSurface } from "./client/web.ts";
import { createToastBridge } from "./client/toast.tsx";
import { localDaemonIdentity } from "./client/identity.ts";
import { resolveLocalPath } from "./shared/resolve-path.ts";
import { openLocalPath } from "./shared/open-path.ts";
import { desktopDiagnosticRpc, type DesktopDiagnostic } from "./shared/diagnostic.ts";
import { pathMappingsWatch } from "./shared/path-mapping.ts";
import { PathMappingSettings } from "./client/settings.tsx";

export default function contribute(client: PluginClientContext) {
  const web = webSurface();
  const toast = createToastBridge();
  // Identifies this app-side bundle instance (one contribute per host installation
  // per app load) so diagnostic reports say WHERE the failure happened (27B).
  const appInstanceId = `cce-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return installClickExplorer({
    getDaemonIdentity: () => localDaemonIdentity(client),
    openPath: (path, confirmedTarget) => client.rpc(openLocalPath, confirmedTarget ? { path, confirmedTarget } : { path }),
    resolvePath: (path) => client.rpc(resolveLocalPath, { path }),
    appInstanceId,
    watchMappings: (onChange) => {
      const subscription = client.subscribe(pathMappingsWatch, {}, (event) => onChange(event.mappings));
      // Until mappings arrive (or if the host refuses), Linux links stay with Paseo.
      subscription.ready.catch(() => {});
      return () => subscription();
    },
    // Local UI (the toast bridge) only makes sense on the desktop's own daemon.
    registerLocalUi: () => {
      const stopBridge = client.addComposerPillItem({ id: "click-explorer-toast", title: "点击用默认程序打开", Component: toast.ToastBridge });
      return () => { stopBridge(); };
    },
    // The settings screen is registered separately: it stays reachable when the
    // local desktop bridge failed, so Linux path mappings can still be adjusted.
    registerSettingsScreen: () => {
      const stopSettings = client.addSettingsScreen({ id: "path-mappings", title: "Linux 路径映射", icon: "FolderOpen", Component: PathMappingSettings });
      return () => { stopSettings(); };
    },
    reportDiagnostic: (report: DesktopDiagnostic) => {
      void client.rpc(desktopDiagnosticRpc, report).catch(() => { /* diagnostics are best-effort */ });
    },
  }, web && { ...web, showError: (message: string) => toast.show(message) });
}
