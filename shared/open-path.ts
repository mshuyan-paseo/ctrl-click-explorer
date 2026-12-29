import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const openLocalPath = defineRpc({
  name: "local-path.open",
  permissions: ["daemon.manage"],
  input: z.object({
    path: z.string().min(3).max(32767),
    /** Actual target shown in the confirmation dialog (realPath ?? path), echoed only after consent. Anti-misclick witness, not authentication. */
    confirmedTarget: z.string().min(1).max(32767).optional(),
    /** Legacy clients sent only `confirmed: true`; kept solely to recognise them and ask for a UI refresh. Never authorizes an open. */
    confirmed: z.boolean().optional(),
  }),
  output: z.object({ path: z.string(), kind: z.enum(["directory", "file"]) }),
});
