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

/** 224-B CCE-02: external UI error reasons are strictly capped after redaction. */
export const MAX_UI_ERROR_CHARS = 1000;
/** 224-B CCE-02: the final assembled prompt/toast text is bounded too. */
export const MAX_UI_MESSAGE_CHARS = 1000;
const UI_TRUNCATION_MARKER = '…[truncated]';

/** Display-only truncation for already-safe text (user-visible target paths are never re-redacted here). */
export function boundUiText(text: string, maxLength: number = MAX_UI_MESSAGE_CHARS): string {
  const value = String(text);
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : MAX_UI_MESSAGE_CHARS;
  if (value.length <= limit) return value;
  if (limit <= UI_TRUNCATION_MARKER.length) return value.slice(0, limit);
  return value.slice(0, limit - UI_TRUNCATION_MARKER.length) + UI_TRUNCATION_MARKER;
}

/**
 * 228-B / CCE-F3: callers assembling a fixed title + reason + functional
 * `origin` reserve the title/origin budget first and hand only the remaining
 * budget here. Redaction still always runs before the strict cap; omitted or
 * non-finite limits keep the historical 1000-char default.
 */
export function sanitizeUiError(message: string, maxLength: number = MAX_UI_ERROR_CHARS): string {
  const limit = Number.isFinite(maxLength) ? Math.max(0, Math.floor(maxLength)) : MAX_UI_ERROR_CHARS;
  // Redaction always runs before the strict cap (the shared authority counts the marker inside it).
  return redactPrivateText(message, {
    mode: "all",
    redactEmails: true,
    maxLength: limit,
    truncationMarker: UI_TRUNCATION_MARKER,
  });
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
