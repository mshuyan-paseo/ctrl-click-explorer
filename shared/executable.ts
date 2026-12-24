/**
 * Extensions that execute code when the default handler opens them. Kept as a
 * conservative list in five groups so it stays easy to audit (CCE-R46-01: the
 * comment used to under-count the groups while already listing five bullets, and
 * OVERVIEW.md omitted the shell-registered group below entirely; doc and code now
 * agree on five, locked by tests/executable-docs.test.mjs):
 * - Windows programs, scripts and shell commands: exe, bat, cmd, com, cpl,
 *   hta, js, jse, lnk, msc, msi, msp, pif, ps1, psm1, reg, scr, scf, url,
 *   vbe, vbs, wsb, wsf, wsh.
 * - Interpreter scripts that an installed runtime registers to run on a
 *   double-click: jar, py, pyw, pyz.
 * - Installers and packages that run when opened: appinstaller, appref-ms,
 *   application (ClickOnce), appx, appxbundle, msix, msixbundle.
 * - Other shell-registered formats that run code or installers: chm (compiled
 *   HTML help runs script), xll (Excel add-in DLL), inf (setup information),
 *   sct/wsc (script components), settingcontent-ms, diagcab (troubleshooter
 *   packages), vb/ws (script hosts), gadget, msu (update packages).
 * - Office documents that may carry VBA macros and run them when opened: docm,
 *   dotm, xlsm, xltm, xlam, pptm, potm, ppam, sldm, ppsm, xlsb. Modern OOXML
 *   docx/xlsx/pptx cannot carry macros (the macro-enabled variants are the
 *   separate *m formats above) and are deliberately absent; `.ppsm` (macro-
 *   enabled PowerPoint Show) is the Slideshow sibling of `.pptm` and joins the
 *   same *m group, while macro-free `.pps`/`.ppsx` stay absent. Legacy binary
 *   doc/xls/ppt — and their dot/xlt/pot templates and xla/ppa add-ins — CAN
 *   technically carry VBA, but by explicit user decision they are absent too:
 *   confirming every everyday legacy document would constantly interrupt the
 *   workflow, so their macro risk is intentionally left to the Office Trust
 *   Center policy instead of a plugin confirmation. Visio macro drawings
 *   (.vsdm/.vssm/.vstm) and Access databases (.accdb/.accde) are ALSO absent
 *   by explicit boundary: they are not claimed as covered, and adopting them
 *   requires a separate maintainer decision plus matching docs/tests.
 */
export const EXECUTABLE_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".com", ".cpl", ".hta", ".js", ".jse", ".lnk", ".msc", ".msi", ".msp",
  ".pif", ".ps1", ".psm1", ".reg", ".scr", ".scf", ".url", ".vbe", ".vbs", ".wsb", ".wsf", ".wsh",
  ".jar", ".py", ".pyw", ".pyz",
  ".appinstaller", ".appref-ms", ".application", ".appx", ".appxbundle", ".msix", ".msixbundle",
  ".chm", ".xll", ".inf", ".sct", ".wsc", ".settingcontent-ms", ".diagcab", ".vb", ".ws", ".gadget", ".msu",
  ".docm", ".dotm", ".xlsm", ".xltm", ".xlam", ".pptm", ".potm", ".ppam", ".sldm", ".ppsm", ".xlsb",
]);

export function isExecutablePath(path: string): boolean {
  // 228-B / CCE-F4: a file path may reach us with trailing directory
  // separators and/or trailing whitespace (`setup.exe\`, `macro.docm/ `).
  // Win32 still stats/opens the file itself, so strip that decoration BEFORE
  // taking the basename; otherwise the basename would be empty or whitespace
  // and the executable/macro extension would be missed.
  const trimmed = String(path).replace(/[\\/\s]+$/, "");
  // Win32 silently drops trailing dots and spaces from a path component, so
  // `setup.exe.` opens `setup.exe`. Strip them before reading the extension,
  // otherwise the confirmation guard would never see the executable.
  const name = trimmed.slice(Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/")) + 1).replace(/[. ]+$/, "");
  const dot = name.lastIndexOf(".");
  // D-CCE-02: `dot >= 0` also catches stemless dotfiles like `.bat` / `.exe` / `.ps1`:
  // Win32 PathFindExtension returns `.bat` for them and ShellExecute runs them by extension,
  // so they must trigger the same anti-misclick confirmation. Non-listed dotfiles
  // (`.gitignore`, `.env`) still fail the extension lookup below.
  return dot >= 0 && EXECUTABLE_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

/**
 * Normalize a Windows path for display-equality comparison only (never for
 * opening/deleting): drop the `\\?\` extended prefix, unify separators, resolve
 * `.`/`..`, ignore trailing separators and compare case-insensitively. This
 * keeps ordinary `.exe` confirmations concise when `realpath.native` returns
 * the same target with different casing or separator spelling, while any
 * genuine alias/target difference still shows both paths.
 */
function canonicalWindowsPathForCompare(input: string): string {
  let value = String(input);
  if (value.startsWith("\\\\?\\UNC\\")) value = `\\\\${value.slice(8)}`;
  else if (value.startsWith("\\\\?\\")) value = value.slice(4);
  value = value.replace(/\//g, "\\");
  let prefix = "";
  let rest = value;
  if (value.startsWith("\\\\")) {
    const unc = /^\\\\([^\\]+)\\([^\\]+)(.*)$/.exec(value);
    if (unc) {
      prefix = `\\\\${unc[1]}\\${unc[2]}`;
      rest = unc[3] ?? "";
    } else {
      prefix = "\\\\";
      rest = value.slice(2);
    }
  } else {
    const drive = /^([a-zA-Z]:)(.*)$/.exec(value);
    if (drive) {
      prefix = drive[1]!.toUpperCase();
      rest = drive[2] ?? "";
    } else if (value.startsWith("\\")) {
      prefix = "\\";
      rest = value.slice(1);
    }
  }
  const segments: string[] = [];
  for (const segment of rest.split("\\")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (segments.length > 0) segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return `${prefix}\\${segments.join("\\")}`.toLowerCase();
}

/** True when `realPath` is absent or denotes the same normalized target as the literal path. */
export function isSameExecutableTargetPath(literalPath: string, realPath?: string | null): boolean {
  if (typeof realPath !== "string" || realPath.length === 0) return true;
  return canonicalWindowsPathForCompare(literalPath) === canonicalWindowsPathForCompare(realPath);
}

/**
 * 228-B / CCE-F2: the anti-misclick confirmation and the unconfirmed RPC
 * refusal ALWAYS name the literal path that will actually be handed to the
 * default handler. When `realPath` exists and differs after normalization
 * (8.3 short alias `.DOC`→`.docm` / `.EXE`→`.execonfig`, or a `.exe` symlink
 * whose real target is a harmless-looking file), the actual target is shown
 * too, so both directions are transparent to the user.
 */
export function formatExecutableTarget(literalPath: string, realPath?: string | null): string {
  if (typeof realPath === "string" && realPath.length > 0 && !isSameExecutableTargetPath(literalPath, realPath)) {
    return `${literalPath}\n（实际文件：${realPath}）`;
  }
  return literalPath;
}
