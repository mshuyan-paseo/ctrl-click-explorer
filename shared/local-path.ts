import { mapLinuxPath, type PathMapping } from "./path-mapping.ts";

const FILE_URL_PREFIX = /^file:\/{1,3}(?=[a-z]:[\\/])/i;
// file:///e/x and file:/e/x carry a POSIX path; file://server/x is a network share.
const POSIX_FILE_URL_PREFIX = /^file:(?:\/\/)?(?=\/(?!\/))/i;
const LINE_SUFFIX = /(?:#L\d+(?:C\d+)?(?:-L?\d+(?:C\d+)?)?|:\d+(?::\d+)?(?:-\d+(?::\d+)?)?)$/i;

export type LinkTarget = {
  /** Windows absolute path to open. */
  path: string;
  /** The Linux path from the link when a mapping produced `path`. */
  linuxPath: string | null;
};

/**
 * Turn a clickable href into a Windows absolute path.
 *
 * Accepts bare drive paths (E:\dir\file.ts) and file URLs (file:///E:/dir/file.ts),
 * because Chromium reports the latter once Paseo resolves a workspace-relative
 * link. Absolute Linux paths (/e/dir/file.ts, file:///e/dir/file.ts) are
 * translated through the configured mappings. Anything else returns null so
 * that Paseo's own link handling continues untouched.
 */
export function parseLinkTarget(href: string, mappings: readonly PathMapping[] = []): LinkTarget | null {
  if (typeof href !== "string") return null;
  // Trim first: a link carrying trailing whitespace looks identical but never stats.
  let path = href.trim();
  if (!path) return null;
  // Decode Markdown URL escaping once, retaining literal percent characters.
  try { path = decodeURIComponent(path); } catch { /* already a literal path */ }
  if (/[\x00-\x1f]/.test(path)) return null;
  path = path.replace(FILE_URL_PREFIX, "");
  if (/^[a-z]:[\\/]/i.test(path)) {
    return { path: path.replace(LINE_SUFFIX, "").replace(/\//g, "\\"), linuxPath: null };
  }
  path = path.replace(POSIX_FILE_URL_PREFIX, "").replace(LINE_SUFFIX, "");
  const mapped = mapLinuxPath(path, mappings);
  return mapped ? { path: mapped, linuxPath: path } : null;
}

export function parseLocalPath(href: string, mappings: readonly PathMapping[] = []): string | null {
  return parseLinkTarget(href, mappings)?.path ?? null;
}
