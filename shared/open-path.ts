import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const openLocalPath = defineRpc({
  name: "local-path.open",
  input: z.object({ path: z.string().min(3).max(32767) }),
  output: z.object({
    path: z.string(),
    kind: z.enum(["directory", "file"]),
  }),
});
