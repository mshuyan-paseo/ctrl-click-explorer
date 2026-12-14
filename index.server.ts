import type { PluginServerContext } from "@getpaseo/plugin/server";
import { resolveLocalPath } from "./shared/resolve-path.ts";
import { openLocalPath } from "./shared/open-path.ts";
import { probeLocalPath } from "./server/local-path.ts";
import { openLocalPath as openPathWithDefaultApp } from "./server/open-path.ts";
import { pathMappingSettings, pathMappingsWatch, type PathMapping } from "./shared/path-mapping.ts";

export default function contribute(server: PluginServerContext) {
  server.handle(resolveLocalPath, traceErrors("resolve", probeLocalPath));
  server.handle(openLocalPath, traceErrors("open", openPathWithDefaultApp));

  const mappingSettings = server.registerSettings(pathMappingSettings);
  const currentMappings = (state: Awaited<ReturnType<typeof mappingSettings.read>>): PathMapping[] =>
    // Invalid settings intercept no Linux links: Paseo keeps handling them.
    state.status === "ready" ? state.values.mappings : [];
  // SDK 0.21.2+ invokes a returned cleanup when the subscriber aborts, so the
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
    }).catch((error: Error) => console.warn(`[path-mappings] read/push fail :: ${error.message}`));
    return stop;
  });
  return () => {};
}

function traceErrors<T>(label: string, run: (input: { path: string }) => Promise<T>) {
  return async (input: { path: string }) => {
    try {
      return await run(input);
    } catch (error) {
      console.warn(`[rpc] ${label} fail ${input.path} :: ${(error as Error).message}`);
      throw error;
    }
  };
}
