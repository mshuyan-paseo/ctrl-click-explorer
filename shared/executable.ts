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
 *   dotm, xlsm, xltm, xlam, pptm, potm, ppam, sldm, xlsb. Modern OOXML
 *   docx/xlsx/pptx cannot carry macros (the macro-enabled variants are the
 *   separate *m formats above) and are deliberately absent. Legacy binary
 *   doc/xls/ppt — and their dot/xlt/pot templates and xla/ppa add-ins — CAN
 *   technically carry VBA, but by explicit user decision they are absent too:
 *   confirming every everyday legacy document would constantly interrupt the
 *   workflow, so their macro risk is intentionally left to the Office Trust
 *   Center policy instead of a plugin confirmation.
 */
export const EXECUTABLE_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".com", ".cpl", ".hta", ".js", ".jse", ".lnk", ".msc", ".msi", ".msp",
  ".pif", ".ps1", ".psm1", ".reg", ".scr", ".scf", ".url", ".vbe", ".vbs", ".wsb", ".wsf", ".wsh",
  ".jar", ".py", ".pyw", ".pyz",
  ".appinstaller", ".appref-ms", ".application", ".appx", ".appxbundle", ".msix", ".msixbundle",
  ".chm", ".xll", ".inf", ".sct", ".wsc", ".settingcontent-ms", ".diagcab", ".vb", ".ws", ".gadget", ".msu",
  ".docm", ".dotm", ".xlsm", ".xltm", ".xlam", ".pptm", ".potm", ".ppam", ".sldm", ".xlsb",
]);

export function isExecutablePath(path: string): boolean {
  // Win32 silently drops trailing dots and spaces from a path component, so
  // `setup.exe.` opens `setup.exe`. Strip them before reading the extension,
  // otherwise the confirmation guard would never see the executable.
  const name = path.slice(Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1).replace(/[. ]+$/, "");
  const dot = name.lastIndexOf(".");
  // D-CCE-02: `dot >= 0` also catches stemless dotfiles like `.bat` / `.exe` / `.ps1`:
  // Win32 PathFindExtension returns `.bat` for them and ShellExecute runs them by extension,
  // so they must trigger the same anti-misclick confirmation. Non-listed dotfiles
  // (`.gitignore`, `.env`) still fail the extension lookup below.
  return dot >= 0 && EXECUTABLE_EXTENSIONS.has(name.slice(dot).toLowerCase());
}
