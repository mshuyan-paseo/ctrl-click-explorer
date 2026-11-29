import type { PluginClientContext } from "@getpaseo/plugin/client";
import { installClickExplorer } from "./client/web.ts";
import { resolveLocalPath } from "./shared/resolve-path.ts";
import { openLocalPath } from "./shared/open-path.ts";
import { localDaemonIdentity } from "./shared/daemon-identity.ts";

export default function contribute(client: PluginClientContext) {
  return installClickExplorer({
    getDaemonIdentity: () => client.rpc(localDaemonIdentity, {}),
    openPath: (path) => client.rpc(openLocalPath, { path }),
    resolvePath: (path) => client.rpc(resolveLocalPath, { path }),
  });
}
