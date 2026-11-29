import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const resolveLocalPath = defineRpc({
  name: "local-path.resolve",
  input: z.object({ path: z.string().min(3).max(32767) }),
  output: z.object({
    path: z.string(),
    directory: z.string(),
    kind: z.enum(["directory", "file"]),
  }),
});
