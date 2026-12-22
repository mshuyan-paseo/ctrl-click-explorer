/**
 * CCE user-visible error funnel (dispatch 144-N, closing CCE-Z2-01).
 *
 * `showError`, the toast bridge and the settings screen display diagnostics that
 * originate from RPC rejections, host settings failures or local errors. Those
 * strings may legally carry absolute paths, email addresses or credentials, so
 * every one of them passes through the shared private-text authority first. This
 * module only configures the shared module for CCE's display and client-log
 * surfaces; it keeps no path or credential regex of its own.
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
 * Shared log-line funnel for client-side log exits (the no-bridge toast fallback).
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
