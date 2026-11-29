const FILE_URL_PREFIX = /^file:\/{1,3}(?=[a-z]:[\\/])/i;
const LINE_SUFFIX = /(?:#L\d+(?:-L?\d+)?|:\d+(?::\d+)?)$/i;

/**
 * Turn a clickable href into a Windows absolute path.
 *
 * Accepts bare drive paths (E:\dir\file.ts) and file URLs (file:///E:/dir/file.ts),
 * because Chromium reports the latter once Paseo resolves a workspace-relative
 * link. Anything that is not a local drive path returns null so that normal link
 * handling continues untouched.
 */
export function parseLocalPath(href: string): string | null {
  if (typeof href !== "string") return null;
  // Trim first: a link carrying trailing whitespace looks identical but never stats.
  let path = href.trim();
  if (!path) return null;
  // Decode Markdown URL escaping once, retaining literal percent characters.
  try { path = decodeURIComponent(path); } catch { /* already a literal path */ }
  path = path.replace(FILE_URL_PREFIX, "");
  path = path.replace(LINE_SUFFIX, "");
  if (!/^[a-z]:[\\/]/i.test(path) || /[\x00-\x1f]/.test(path)) return null;
  return path.replace(/\//g, "\\");
}
