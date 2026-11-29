import type { PluginServerContext } from "@getpaseo/plugin/server";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { localDaemonIdentity } from "./shared/daemon-identity.ts";
import { resolveLocalPath } from "./shared/resolve-path.ts";
import { openLocalPath } from "./shared/open-path.ts";
import { inspectLocalPath } from "./server/local-path.ts";
import { openLocalPath as openPathWithDefaultApp } from "./server/open-path.ts";

let cachedServerId: string | null = null;

async function readLocalServerId(): Promise<string> {
  if (cachedServerId) return cachedServerId;
  const serverIdPath = join(process.env.PASEO_HOME ?? join(homedir(), ".paseo"), "server-id");
  const id = (await readFile(serverIdPath, "utf8")).trim();
  if (!id) throw new Error("Empty Paseo server-id");
  cachedServerId = id;
  return id;
}

export default function contribute(server: PluginServerContext) {
  server.handle(localDaemonIdentity, async () => ({
    serverId: await readLocalServerId(),
  }));
  server.handle(resolveLocalPath, traceErrors("resolve", inspectLocalPath));
  server.handle(openLocalPath, traceErrors("open", openPathWithDefaultApp));
  return () => {
    cachedServerId = null;
  };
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
