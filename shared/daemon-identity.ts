import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const localDaemonIdentity = defineRpc({
  name: "local-path.identity",
  input: z.object({}),
  output: z.object({ serverId: z.string().min(1) }),
});
