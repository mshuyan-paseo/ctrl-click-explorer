import { mapLinuxPath, type PathMapping } from "./path-mapping.ts";

export type LinkTarget = {
  /** Windows absolute path to open. */
  path: string;
  /** The Linux path from the link when a mapping produced `path`. */
  linuxPath: string | null;
};

const CONTROL = /[\x00-\x1f]/;
const WINDOWS_DRIVE = /^[a-z]:[\\/]/i;
// file:///E:/x, file:/E:/x and file://E:/x carry a drive path.
const FILE_URL_PREFIX = /^file:\/{1,3}(?=[a-z]:[\\/])/i;
// file:///e/x and file:/e/x carry a POSIX path; file://server/x is a network share.
const POSIX_FILE_URL_PREFIX = /^file:\/{0,2}(?=\/(?!\/))/i;

// Line reference syntax Paseo 0.22.4 accepts when it classifies a token as a file
// link (classifyAssistantFileLink in the app bundle; unchanged since 0.20.3). A
// suffix only counts when its numbers are valid; otherwise the text is part of
// the file name.
const HASH_LINES = /^L(\d+)(?:C\d+)?(?:-L?(\d+)(?:C\d+)?)?$/i;
const COLON_LINES = /^(.+?):(\d+)(?::\d+)?(?:-(\d+)(?::\d+)?)?$/;
const PAREN_LINES = /^(.+?)\((\d+)(?:,\d+)?(?:-(\d+)(?:,\d+)?)?\)$/;
const WORDS_LINES = /^(.+?)\s+lines?\s+(\d+)(?:-(\d+))?$/i;

function validLines(start: string | undefined, end: string | undefined): boolean {
  if (start === undefined) return false;
  const first = Number(start);
  const last = end === undefined ? first : Number(end);
  return Number.isInteger(first) && first > 0 && Number.isInteger(last) && last >= first;
}

/** `path:12`, `path:12:3`, `path:12-20`, `path:12:3-20:5`, `path(12)`, `path line 12` ... */
function stripInlineLines(path: string): string {
  const match = COLON_LINES.exec(path) ?? PAREN_LINES.exec(path) ?? WORDS_LINES.exec(path);
  if (!match || match[1] === undefined || !validLines(match[2], match[3])) return path;
  return match[1];
}

/**
 * Paseo treats `#L12`, `#L12C3-L20C5` and `#L12-20` as line references and an empty
 * fragment as none; any other `#fragment` means the token is not a file link.
 */
function stripHashLines(path: string): string | null {
  const index = path.indexOf("#");
  if (index < 0) return path;
  const hash = path.slice(index + 1);
  const match = HASH_LINES.exec(hash);
  if (hash !== "" && !(match && validLines(match[1], match[2]))) return null;
  return path.slice(0, index);
}

function decodePath(path: string): string {
  // Decode Markdown URL escaping once; a literal path such as 100% stays as is.
  try { return decodeURIComponent(path); } catch { return path; }
}

/**
 * Unified ADS contract (A3-4.1): after the drive prefix `^[a-zA-Z]:[\\/]` a
 * Windows local path must contain no further colon. `::$DATA`,
 * `::$INDEX_ALLOCATION` and any `:stream` are NTFS alternate data stream
 * suffixes, not file names; they would bypass the extension-based executable
 * confirmation while stat still hits the real file. Valid numeric `:line` /
 * `:line:col` references are already stripped by `stripInlineLines` before this
 * check runs. Such links are handed back to Paseo (null), never opened here.
 */
function hasStreamSuffix(path: string): boolean {
  return path.slice(2).includes(":");
}

/**
 * Win32 `GetFileAttributesEx` and `explorer.exe` silently drop trailing dots
 * and spaces from every component, so `setup.exe.` or `dir.\\file.txt` resolve
 * to a different real path than the one shown. Such a link would bypass the
 * extension-based executable confirmation; hand it back to Paseo (null).
 */
function hasTrailingDotOrSpaceSegment(path: string): boolean {
  return path.split(/[\\/]/).some((segment) => segment.length > 0 && /[. ]$/.test(segment));
}

/**
 * Deliberately more conservative than Paseo. The host strips one leading and
 * one trailing quote independently (any of ' " `, not necessarily the same
 * character); this plugin only strips a matching pair of the same quote
 * character. A lone quote is part of the name, as in `E:/dir/O'Brien`, and
 * text with unpaired quotes is not recognised as a local path here — it is
 * handed back to Paseo, which applies its own rule.
 */
function normalize(path: string): string | null {
  let text = path.trim();
  if (text.length >= 2 && /^['"`]$/.test(text[0]!) && text.at(-1) === text[0]) {
    text = text.slice(1, -1);
  }
  text = text.trim();
  return text ? text.replace(/\\/g, "/") : null;
}

/**
 * Turn a clickable href into a Windows absolute path.
 *
 * Accepts bare drive paths (E:\dir\file.ts), file URLs (file:///E:/dir/file.ts)
 * and the line references Paseo recognises on both, because that is what the
 * app renders once it resolves a workspace-relative or inline-code file link.
 * Absolute Linux paths (/e/dir/file.ts, file:///e/dir/file.ts) are translated
 * through the configured mappings. Anything else returns null so that Paseo's
 * own link handling, including its context menu, continues untouched.
 */
export function parseLinkTarget(href: string, mappings: readonly PathMapping[] = []): LinkTarget | null {
  if (typeof href !== "string") return null;
  // Trim outer unencoded whitespace BEFORE URL decoding so literal %20 trailing
  // spaces in file names survive decoding and hit hasTrailingDotOrSpaceSegment.
  let path = href.trim();
  if (!path || CONTROL.test(path)) return null;
  path = path.replace(FILE_URL_PREFIX, "");
  // D-CCE-01: `file://server/share` carries a non-empty authority — a network share that must
  // stay with Paseo. Reject it before the POSIX strip, whose `\/{0,2}` backtracking would
  // otherwise eat one slash and misread it as `/server/share` (then map it to a local path).
  // Drive forms (`file://E:/...`) were already stripped by FILE_URL_PREFIX above;
  // `file:///abs` and `file:/abs` have an empty authority and stay valid POSIX candidates.
  if (/^file:\/\/[^/]/i.test(path)) return null;
  path = path.replace(POSIX_FILE_URL_PREFIX, "");
  path = stripInlineLines(path);
  const withoutHash = stripHashLines(path);
  if (withoutHash === null) return null;
  const trimmed = normalize(withoutHash);
  if (!trimmed) return null;
  const decoded = decodePath(trimmed);
  if (!decoded || CONTROL.test(decoded)) return null;
  const normalized = decoded.replace(/\\/g, "/");
  if (WINDOWS_DRIVE.test(normalized)) {
    if (hasStreamSuffix(normalized) || hasTrailingDotOrSpaceSegment(normalized)) return null;
    return { path: normalized.replace(/\//g, "\\"), linuxPath: null };
  }
  const mapped = mapLinuxPath(normalized, mappings);
  // A mapped Linux path must obey the same contract: a colon in the source
  // would otherwise smuggle a stream suffix into the Windows result, and a
  // trailing dot/space segment would be silently rewritten by Win32.
  if (!mapped || hasStreamSuffix(mapped) || hasTrailingDotOrSpaceSegment(mapped)) return null;
  return { path: mapped, linuxPath: normalized };
}
