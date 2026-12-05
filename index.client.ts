import type { PluginClientContext } from "@getpaseo/plugin/client";
import { installClickExplorer } from "./client/web.ts";
import { resolveLocalPath } from "./shared/resolve-path.ts";
import { openLocalPath } from "./shared/open-path.ts";
import { localDaemonIdentity } from "./shared/daemon-identity.ts";
import { pathMappingsWatch } from "./shared/path-mapping.ts";
import { PathMappingSettings } from "./client/settings.tsx";

export default function contribute(client: PluginClientContext) {
  return installClickExplorer({
    getDaemonIdentity: () => client.rpc(localDaemonIdentity, {}),
    openPath: (path) => client.rpc(openLocalPath, { path }),
    resolvePath: (path) => client.rpc(resolveLocalPath, { path }),
    watchMappings: (onChange) => {
      const subscription = client.subscribe(pathMappingsWatch, {}, (event) => onChange(event.mappings));
      // Until mappings arrive (or if the host refuses), Linux links stay with Paseo.
      subscription.ready.catch(() => {});
      return () => subscription();
    },
    registerLocalUi: () =>
      client.addSettingsScreen({ id: "path-mappings", title: "Linux 路径映射", icon: "FolderOpen", Component: PathMappingSettings }),
  });
}
