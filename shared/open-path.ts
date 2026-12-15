import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const openLocalPath = defineRpc({
  name: "local-path.open",
  input: z.object({
    path: z.string().min(3).max(32767),
    /** Required (true) to open a code-executing file; the client sets it only after the user confirmed. */
    confirmed: z.boolean().optional(),
  }),
  output: z.object({
    path: z.string(),
    kind: z.enum(["directory", "file"]),
  }),
});
