import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const openLocalPath = defineRpc({
  name: "local-path.open",
  input: z.object({
    path: z.string().min(3).max(32767),
    /**
     * Client-side anti-misclick confirmation flag: the caller sets it to true
     * only after the user explicitly confirmed launching a code-executing file
     * in the UI. It is NOT a server-side authentication boundary — a direct RPC
     * caller can set the flag itself; the server check only enforces that the
     * confirmation contract is carried on the request.
     */
    confirmed: z.boolean().optional(),
  }),
  output: z.object({
    path: z.string(),
    kind: z.enum(["directory", "file"]),
  }),
});
