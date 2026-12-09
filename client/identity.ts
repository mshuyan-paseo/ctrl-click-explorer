import type { PluginClientContext } from "@getpaseo/plugin/client";

/**
 * The id of the daemon this plugin installation runs on. Every connected daemon
 * loads its own copy of this plugin and binds `client.paseo` to that daemon, so
 * `hosts.list().self` is always the local installation's daemon. When the list
 * cannot be fetched the promise rejects and the caller keeps native link handling.
 */
export async function localDaemonIdentity(client: Pick<PluginClientContext, "paseo">): Promise<{ serverId: string }> {
  return { serverId: (await client.paseo.hosts.list()).self.serverId };
}
