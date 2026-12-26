import type { PluginServerContext } from "@getpaseo/plugin/server";
import { resolveLocalPath } from "./shared/resolve-path.ts";
import { openLocalPath } from "./shared/open-path.ts";
import { desktopDiagnosticRpc } from "./shared/diagnostic.ts";
import { captureTarget } from "./server/local-path.ts";
import { openLocalPath as openPathWithDefaultApp } from "./server/open-path.ts";
import { disposeDefaultFsProbe } from "./server/fs-probe.ts";
import { pathMappingSettings, pathMappingsWatch, type PathMapping } from "./shared/path-mapping.ts";
import { sanitizeLogLine } from "./server/log-sanitize.ts";

export default function contribute(server: PluginServerContext) {
  server.handle(resolveLocalPath, traceErrors("resolve", captureTarget));
  server.handle(openLocalPath, traceErrors("open", openPathWithDefaultApp));
  // Renderer-side console output never reaches `paseo plugin logs`; the client
  // forwards desktop-bridge degradations here. Reports are structural only
  // (reason codes + missing capability names), never paths or credentials.
  // 27B: reports carry where they happened (installation host, desktop
  // machine/daemon, app instance) because the reporting installation's host may
  // differ from the desktop machine where the failure occurred (26B §2).
  // `daemon-not-ready` is the normal startup window: informational stdout, not
  // an error; the client keeps re-confirming instead of giving up.
  server.handle(desktopDiagnosticRpc, async (report) => {
    const missing = report.missingFields?.length ? `（缺失能力：${report.missingFields.join("、")}）` : "";
    const where = [
      report.installationHostId ? `安装宿主=${report.installationHostId}` : null,
      report.desktopHostname ? `桌面主机=${report.desktopHostname}` : null,
      report.desktopServerId ? `桌面守护=${report.desktopServerId}` : null,
      report.desktopStatus ? `桌面状态=${report.desktopStatus}` : null,
      report.appInstanceId ? `应用实例=${report.appInstanceId}` : null,
    ].filter(Boolean).join("，");
    const line = sanitizeLogLine(`[ctrl-click-explorer] 桌面桥诊断（${report.reason}）${missing}${where ? `〔${where}〕` : ""}：${report.detail}`);
    if (report.reason === "daemon-not-ready") console.log(line);
    else console.warn(line);
    return { ok: true as const };
  });

  const mappingSettings = server.registerSettings(pathMappingSettings);
  const currentMappings = (state: Awaited<ReturnType<typeof mappingSettings.read>>): PathMapping[] =>
    // Invalid settings intercept no Linux links: Paseo keeps handling them.
    state.status === "ready" ? state.values.mappings : [];
  // The host invokes the returned cleanup when the subscriber aborts, so the
  // subscription owns its teardown instead of a separate signal listener.
  server.handle(pathMappingsWatch, (_input, context) => {
    let changed = false;
    const stop = mappingSettings.subscribe((state) => {
      changed = true;
      // A push rejected by an aborted subscription must not become an
      // unhandled rejection; the watch owner is gone, so there is nobody to
      // deliver it to.
      context.push({ mappings: currentMappings(state) }).catch(() => {});
    });
    // The initial read may race the subscription's first push; whichever lands
    // first wins and the other is suppressed.
    void mappingSettings.read().then((state) => {
      if (!changed && !context.signal.aborted) return context.push({ mappings: currentMappings(state) });
    }).catch((error: Error) => console.warn(sanitizeLogLine(`[path-mappings] read/push fail :: ${error.message}`)));
    return stop;
  });
  // R139 r2 / S-02: the host invokes this cleanup on plugin unload. Explicitly
  // dispose the helper-process pool here instead of relying only on process exit.
  return () => {
    disposeDefaultFsProbe();
  };
}

function traceErrors<I extends { path: string }, T>(label: string, run: (input: I) => Promise<T>) {
  return async (input: I) => {
    try {
      return await run(input);
    } catch (error) {
      console.warn(sanitizeLogLine(`[rpc] ${label} fail ${input.path} :: ${(error as Error).message}`));
      throw error;
    }
  };
}
