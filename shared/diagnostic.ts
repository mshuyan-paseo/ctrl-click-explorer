import { defineRpc, type RpcInput } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Desktop-bridge degradation report. The renderer console never reaches
 * `paseo plugin logs`, so the client forwards a structural report through this
 * RPC and the host logs it. It carries reason codes and missing capability
 * names only — never any path, credential or other user data.
 *
 * 27B: every report carries WHERE it happened — the installation's host, the
 * desktop machine/daemon the bridge queried, and the app-side bundle instance —
 * because a failing installation reports to its own host, which may be a
 * different machine than the desktop app where the failure occurred (26B §2).
 * `daemon-not-ready` is the startup-window classification: the bridge answered
 * but the local daemon has no id yet. It is informational (stdout on the host),
 * never an error, and the client keeps re-confirming instead of giving up.
 */
export const desktopDiagnosticRpc = defineRpc({
  name: "desktop.diagnostic",
  permissions: ["daemon.manage"],
  input: z.object({
    reason: z.enum([
      "bridge-invoke-missing",
      "desktop-bridge-failed",
      "daemon-identity-failed",
      "bridge-editor-missing",
      "daemon-not-ready",
    ]),
    missingFields: z.array(z.string().max(80)).max(16).optional(),
    detail: z.string().max(200),
    /** The installation's own daemon serverId (the host this report lands on), when known. */
    installationHostId: z.string().max(120).optional(),
    /** The desktop app's local daemon serverId, when the bridge ever returned one. */
    desktopServerId: z.string().max(120).optional(),
    /** Hostname of the desktop machine where the failure happened, when the bridge reported it. */
    desktopHostname: z.string().max(120).optional(),
    /** Last desktop daemon status the bridge reported (stopped / errored / running / …). */
    desktopStatus: z.string().max(60).optional(),
    /** Identifies the app-side bundle instance (per contribute) that observed the failure. */
    appInstanceId: z.string().max(80).optional(),
  }),
  output: z.object({ ok: z.literal(true) }),
});
export type DesktopDiagnostic = RpcInput<typeof desktopDiagnosticRpc>;
