/**
 * Unified single-line, length-bounded server log helper (fix-51d G4-05, rewired
 * to the shared private-text authority by dispatch 144-N).
 *
 * Every server error/warn line that may carry a user path, an email address, a raw
 * error message or credential material goes through this so logs stay single-line,
 * bounded, and free of private paths / credential plaintext. All path, credential
 * and email rules live in `shared/private-text-redaction.ts` (synced from the fleet
 * master template); the folding + 800-char limit + `…[truncated]` implementation
 * lives in `shared/ui-error.ts` (`sanitizeUiLogLine`) because the host compiler
 * forbids the client bundle from importing server-only modules. This server module
 * stays the server-facing name and delegates to it.
 */
import { MAX_LOG_LINE, sanitizeUiLogLine } from "../shared/ui-error.ts";

/** Maximum total length of a sanitized log line (including the truncation marker). */
export { MAX_LOG_LINE };

/** Collapse newlines, then delegate path/credential/email redaction and the strict cap to the shared module. */
export function sanitizeLogLine(value: string): string {
  return sanitizeUiLogLine(value);
}
