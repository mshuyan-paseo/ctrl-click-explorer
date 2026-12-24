/**
 * Single authority for whether a resolved target opens directly or asks for
 * confirmation. Only ACTIVE_DIRECT_STRATEGY reads the type tables; switching
 * policy means replacing that function alone, leaving capture, RPC contracts,
 * confirmation UI and opening untouched.
 */
import type { TargetDecision, TargetReason } from "../shared/target-display.ts";

export type { TargetDecision, TargetReason } from "../shared/target-display.ts";
export type ClassificationInput = { kind: "file" | "directory"; openPath: string; realPath: string | null };
export type ExtPair = { literalExt: string | null; canonicalExt: string | null };
export type TargetVerdict = { decision: TargetDecision; reason: TargetReason };
export type DirectStrategy = (ext: ExtPair) => TargetVerdict;

// Positively classified direct-open types: text/source/data/config/logs and
// project files, images/fonts/media/archives, viewer-rendered documents, and
// macro-free modern OOXML. Each has no default code-executing handler; `.js`
// and `.jse` stay out (Windows Script Host), as do `.sh`, macro-enabled Office,
// legacy binary `.pps`, Visio macro drawings and Access. When unsure, leave a type out: unknown confirms.
export const DIRECT_TYPES: ReadonlySet<string> = new Set(`
.txt .md .markdown .rst .adoc .log .csv .tsv .json .jsonc .json5 .jsonl .yaml .yml .toml .ini .cfg .conf
.properties .env .editorconfig .gitignore .gitattributes .dockerignore .npmrc .nvmrc .prettierrc .eslintrc
.gitkeep .map .snap .lock .diff .patch .ipynb .ts .mts .cts .tsx .jsx .mjs .cjs .vue .svelte .astro .css
.scss .less .xml .xsd .xsl .xslt .c .h .cc .cpp .cxx .hpp .hh .csproj .sln .cs .fs .fsx .go .rs .zig .nim .dart
.java .kt .kts .scala .groovy .gradle .swift .tf .hcl .proto .graphql .gql .prisma .sql .tex .bib .srt .vtt .po
.bmp .png .jpg .jpeg .gif .webp .ico .tif .tiff .avif .mp3 .wav .flac .ogg .m4a .aac .mp4 .mkv .mov .webm
.avi .wmv .flv .m4v .zip .7z .rar .tar .gz .tgz .bz2 .xz .zst .lz4 .ttf .otf .woff .woff2 .eot
.pdf .html .htm .xhtml .svg .mht .mhtml .docx .dotx .xlsx .xltx .pptx .ppsx .potx .vsdx .vssx .vstx
.rtf .odt .ods .odp .epub
`.trim().split(/\s+/));

/** Legacy binary Office formats opened directly by explicit user decision; they are exempt, not known safe. */
export const LEGACY_OFFICE_EXEMPT: ReadonlySet<string> = new Set(".doc .xls .ppt .dot .xlt .pot .xla .ppa".split(" "));

/** Last dot suffix of the final path component, including stemless dotfiles; null when there is no dot. */
export function effectiveExtension(path: string): string | null {
  const trimmed = String(path).replace(/[\\/]+$/, "");
  const name = trimmed.slice(Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/")) + 1);
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32)) : null;
}

/** Current policy: known-safe direct, everything else confirm, plus legacy Office exemption; both names must pass. */
export const ACTIVE_DIRECT_STRATEGY: DirectStrategy = ({ literalExt, canonicalExt }) => {
  if (literalExt === null && canonicalExt === null) return { decision: "direct", reason: "extensionless" };
  if (literalExt !== null && canonicalExt !== null) {
    if (DIRECT_TYPES.has(literalExt) && DIRECT_TYPES.has(canonicalExt)) return { decision: "direct", reason: "known-inert" };
    if (LEGACY_OFFICE_EXEMPT.has(literalExt) && LEGACY_OFFICE_EXEMPT.has(canonicalExt)) return { decision: "direct", reason: "legacy-office-exempt" };
  }
  return { decision: "confirm", reason: "not-known-inert" };
};

export function classifyTarget(input: ClassificationInput, strategy: DirectStrategy = ACTIVE_DIRECT_STRATEGY): TargetVerdict {
  if (input.kind === "directory") return { decision: "direct", reason: "directory" };
  if (input.realPath === null) return { decision: "confirm", reason: "canonical-unresolved" };
  return strategy({ literalExt: effectiveExtension(input.openPath), canonicalExt: effectiveExtension(input.realPath) });
}
