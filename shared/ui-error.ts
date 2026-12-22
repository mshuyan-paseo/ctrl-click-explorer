/**
 * CCE user-visible error funnel (dispatch 144-N, closing CCE-Z2-01).
 *
 * The external error reason of RPC rejections / local errors (`error.message`)
 * and the host settings `saveError` may carry other people's absolute paths,
 * email addresses or credentials, so those strings pass through the shared
 * private-text authority first. D146-N ruling: the USER'S OWN clicked target
 * path and the before/after Linux→Windows mapping paths are visible functional
 * context on the local desktop surface (already on screen in the link) and are
 * intentionally NOT passed through `sanitizeUiError`; the mounted toast API is
 * also not re-redacted. This module only configures the shared module for CCE's
 * external-reason display funnel and client/server log lines; it keeps no path
 * or credential regex of its own.
 *
 * Unlike the server log helper, the UI funnel keeps line breaks: CCE's notices are
 * deliberately two-part (`title\ndetail`) and are rendered as such by the host
 * toast/error surfaces. Confirm dialogs that intentionally show the program path
 * that is about to execute are an explicit functional exception and never pass
 * through this funnel.
 */
import { redactPrivateText } from "./private-text-redaction.ts";

export function sanitizeUiError(message: string): string {
  return redactPrivateText(message, { mode: "all", redactEmails: true });
}

/**
 * Shared log-line funnel for client-side LOG exits (the no-bridge toast fallback,
 * which redacts the whole line even though the mounted UI toast shows the user's
 * target/mapping paths raw).
 * `server/log-sanitize.ts` delegates its `sanitizeLogLine` here as well, so both
 * sides of the plugin use one implementation: fold newlines into ` ⏎ `, then let
 * the shared authority redact paths/credentials/emails and apply the strict
 * 800-char cap with the historical `…[truncated]` marker counted inside the cap.
 * Kept in `shared/` (not `server/`) because the host compiler forbids importing
 * server-only modules into the client bundle.
 */
export const MAX_LOG_LINE = 800;
const LOG_TRUNCATION_MARKER = '…[truncated]';

export function sanitizeUiLogLine(value: string): string {
  const line = String(value).replace(/[\r\n]+/g, ' ⏎ ');
  return redactPrivateText(line, {
    mode: 'all',
    redactEmails: true,
    maxLength: MAX_LOG_LINE,
    truncationMarker: LOG_TRUNCATION_MARKER,
  });
}
