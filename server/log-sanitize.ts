/**
 * fix-51d G4-05 — unified single-line, length-bounded, credential-redacted server
 * log helper. Every server error/warn line that may carry a user path or a raw
 * error message goes through this so logs stay single-line, bounded, and free of
 * credential plaintext (Bearer / api_key= / token= / URL user:pass@).
 */

/** Maximum total length of a sanitized log line (including the truncation marker). */
export const MAX_LOG_LINE = 800;
const TRUNCATION_MARKER = '…[truncated]';

const SECRET_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]'],
  [/\bBasic\s+[A-Za-z0-9+/=]+/gi, 'Basic [REDACTED]'],
  [/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?token|client[_-]?secret|auth[_-]?token|token|secret|password|passwd|authorization)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1=[REDACTED]'],
  [/([a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:)[^/\s@]+@/gi, '$1[REDACTED]@'],
];

/** Collapse newlines, redact credential patterns, and bound the line to MAX_LOG_LINE. */
export function sanitizeLogLine(value: string): string {
  let line = String(value).replace(/[\r\n]+/g, ' ⏎ ');
  for (const [pattern, replacement] of SECRET_PATTERNS) line = line.replace(pattern, replacement);
  if (line.length > MAX_LOG_LINE) line = line.slice(0, MAX_LOG_LINE - TRUNCATION_MARKER.length) + TRUNCATION_MARKER;
  return line;
}
