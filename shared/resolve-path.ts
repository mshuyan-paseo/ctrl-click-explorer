import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { TARGET_REASONS } from "./target-display.ts";

export const resolveLocalPath = defineRpc({
  name: "local-path.resolve",
  permissions: ["daemon.manage"],
  input: z.object({ path: z.string().min(3).max(32767) }),
  output: z.discriminatedUnion("exists", [
    z.object({
      exists: z.literal(true),
      /** Clean literal path that is displayed and handed to the default handler. */
      path: z.string(),
      directory: z.string(),
      kind: z.enum(["directory", "file"]),
      /** Canonical final path from realpath.native when available; display/classification only, never opened. */
      realPath: z.string().nullable(),
      /** Server decision from the single classifyTarget policy. */
      decision: z.enum(["direct", "confirm"]),
      reason: z.enum(TARGET_REASONS),
    }),
    z.object({
      exists: z.literal(false),
      path: z.string(),
      code: z.string(),
    }),
  ]),
});
