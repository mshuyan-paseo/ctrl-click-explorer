import { defineRpc, type RpcInput } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Desktop-bridge degradation report. The renderer console never reaches
 * `paseo plugin logs`, so the client forwards a structural report through this
 * RPC and the host logs it. It carries reason codes and missing capability
 * names only — never any path, credential or other user data.
 */
export const desktopDiagnosticRpc = defineRpc({
  name: "desktop.diagnostic",
  input: z.object({
    reason: z.enum([
      "bridge-invoke-missing",
      "desktop-bridge-failed",
      "daemon-identity-failed",
      "bridge-editor-missing",
    ]),
    missingFields: z.array(z.string()).optional(),
    detail: z.string().max(200),
  }),
  output: z.object({ ok: z.literal(true) }),
});
export type DesktopDiagnostic = RpcInput<typeof desktopDiagnosticRpc>;
