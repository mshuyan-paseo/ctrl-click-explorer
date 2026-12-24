import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const resolveLocalPath = defineRpc({
  name: "local-path.resolve",
  input: z.object({ path: z.string().min(3).max(32767) }),
  output: z.discriminatedUnion("exists", [
    z.object({
      exists: z.literal(true),
      path: z.string(),
      directory: z.string(),
      kind: z.enum(["directory", "file"]),
      /** 224-B CCE-01: literal-or-real executable/macro judgement (authoritative for confirmation). */
      executable: z.boolean().default(false),
      /** Real long path from realpath.native when available; display only, never the opened path. */
      realPath: z.string().nullable().default(null),
    }),
    z.object({
      exists: z.literal(false),
      path: z.string(),
      code: z.string(),
    }),
  ]),
});
