import type { DomClickEvent, DomDocument, DomElement } from "./dom.ts";
import { parseLinkTarget } from "../shared/local-path.ts";
import { INVALID_TARGET_RESPONSE, TARGET_REASONS, formatConsentPrompt, type TargetDecision, type TargetReason } from "../shared/target-display.ts";
import type { DesktopDiagnostic } from "../shared/diagnostic.ts";
import type { PathMapping } from "../shared/path-mapping.ts";
import { MAX_UI_MESSAGE_CHARS, boundUiText, sanitizeUiError } from "../shared/ui-error.ts";

export type ResolvedPath =
  | {
      exists: true;
      path: string;
      directory: string;
      kind: "directory" | "file";
      // Canonical final path for display only; the opened path always stays `path`.
      realPath?: string | null;
      // Server classification; the client never derives it from the path itself.
      decision?: TargetDecision;
      reason?: TargetReason;
    }
  | { exists: false; path: string; code: string };
type ReadyResolvedPath = Extract<ResolvedPath, { exists: true }> & { realPath: string | null; decision: TargetDecision; reason: TargetReason };

/** Fail closed on incomplete/old-server responses: never guess a decision or open without one. */
function isReadyResolvedPath(value: Extract<ResolvedPath, { exists: true }>): value is ReadyResolvedPath {
  return typeof value.path === "string" && typeof value.directory === "string" && (value.kind === "directory" || value.kind === "file")
    && (typeof value.realPath === "string" || value.realPath === null) && (value.decision === "direct" || value.decision === "confirm")
    && typeof value.reason === "string" && (TARGET_REASONS as readonly string[]).includes(value.reason);
}

type AskOptions = { kind?: "question" | "warning" | "error"; title?: string; okLabel?: string; cancelLabel?: string };
export type DesktopBridge = {
  platform: string;
  invoke?: (command: string) => Promise<unknown>;
  editor?: {
    listTargets(): Promise<{ id: string; kind: string }[]>;
    openTarget(input: { editorId: string; workspacePath: string; filePath?: string }): Promise<void>;
  };
  dialog?: { ask(message: string, options?: AskOptions): Promise<boolean> };
};

export type ClickExplorerActions = {
  /** Only the installation on this desktop machine may intercept local links. */
  getDaemonIdentity?: () => Promise<{ serverId: string }>;
  /** Open the path the way a double click does: through its registered default application. */
  /** After acceptance, `confirmedTarget` is the actual target shown in the dialog; direct targets send `path` alone. Not authentication. */
  openPath: (path: string, confirmedTarget?: string) => Promise<unknown>;
  /** Locate the path in the file manager (Ctrl+click). */
  resolvePath: (path: string) => Promise<ResolvedPath>;
  /** Follow this daemon's Linux-to-Windows path mappings; returns a stop function. */
  watchMappings?: (onChange: (mappings: PathMapping[]) => void) => () => void;
  /** Register local UI (toast bridge) that only makes sense on the desktop's own daemon; returns a cleanup. */
  registerLocalUi?: () => () => void;
  /**
   * Register the settings screen on its own: it stays reachable when the local
   * desktop bridge failed, so Linux path mappings can still be viewed and
   * adjusted. Never registered for a remote host's (`mismatch`) installation.
   */
  registerSettingsScreen?: () => () => void;
  /** Identifies the app-side bundle instance (per contribute) for diagnostic reports. */
  appInstanceId?: string;
  /** Forward a structural desktop-bridge degradation report to the host log; best-effort. */
  reportDiagnostic?: (report: DesktopDiagnostic) => void;
};

/** What the gesture needs from its host; the web layer supplies it from the DOM. */
export type Surface = {
  document: DomDocument;
  desktop: DesktopBridge | undefined;
  showError: (message: string) => void;
  confirm: (message: string) => Promise<boolean>;
  /** Hand a click back to the page so Paseo's own link handling runs. */
  replayClick: (anchor: DomElement) => void;
  /** Gives up on a stuck RPC so later clicks are not blocked forever. */
  timeoutMs?: number;
  /** Gives up on a stuck identity lookup; see `DEFAULT_IDENTITY_TIMEOUT_MS`. */
  identityTimeoutMs?: number;
  /** Delay before each retry of the identity lookup; see `DEFAULT_IDENTITY_RETRY_DELAYS_MS`. */
  identityRetryDelaysMs?: readonly number[];
  /** Waits between identity retries; injectable so tests never really sleep. */
  sleep?: (ms: number) => Promise<void>;
  /** Reports that the identity lookup was given up; defaults to `console.warn`. */
  warn?: (message: string) => void;
  /**
   * Selector for the rendered message area. Linux path mappings are only
   * applied to links inside it, so the app's own site-relative routes that
   * happen to start with a mapped prefix are never mistaken for local files.
   */
  messageLinkSelector?: string;
  /** Delays between re-confirmation rounds after a failed round; last entry repeats, capped. */
  identityRoundDelaysMs?: readonly number[];
  /** Consecutive bridge/identity failure rounds before the persistent-failure report. */
  persistentReportRounds?: number;
  /** Consecutive daemon-not-ready rounds before emitting the informational diagnostic once. */
  notReadyReportRounds?: number;
  /** Debug-level sink for transient waiting states; defaults to console.debug. */
  debug?: (message: string) => void;
};

/** Upper bound for one click's resolve/open/reveal round trip. */
export const DEFAULT_ACTION_TIMEOUT_MS = 10_000;

/** Upper bound for one attempt to confirm the local daemon's identity. */
export const DEFAULT_IDENTITY_TIMEOUT_MS = 10_000;
/** Increasing delays before the identity retries; one first attempt plus one per entry. */
export const DEFAULT_IDENTITY_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 5000];
/**
 * 27B (26B §2): a failed confirmation round is never final. The daemon may simply
 * not be ready yet (app started before its managed daemon), so the client keeps
 * re-confirming with these escalating delays instead of permanently disabling the
 * click takeover. The last entry repeats, capped at IDENTITY_ROUND_DELAY_CAP_MS.
 */
export const DEFAULT_IDENTITY_ROUND_DELAYS_MS: readonly number[] = [5000, 15000, 30000];
export const IDENTITY_ROUND_DELAY_CAP_MS = 60_000;
/** Consecutive bridge/identity failure rounds before reporting a persistent failure. */
export const PERSISTENT_REPORT_ROUNDS = 3;
/** Consecutive daemon-not-ready rounds before reporting the startup window once. */
export const NOT_READY_REPORT_ROUNDS = 3;

/**
 * Paseo marks every rendered chat row container with `data-message-id` (all
 * three row render paths in the current 0.22.4 renderer set it; the attribute
 * has been present since the 0.20.3 renderer). That attribute is this plugin's
 * only dependency for locating the message area.
 * `data-message-text` is only ever queried by the host, never assigned, so
 * selecting on it would be a phantom dependency.
 */
export const DEFAULT_MESSAGE_LINK_SELECTOR = '[data-message-id]';

/**
 * 228-B / CCE-F3 + R139 / C1: user notices are assembled by priority from
 * separate sections, never by cutting or re-redacting the final string:
 *  - the fixed Chinese title/prefix is always shown in full;
 *  - the clicked literal `targetPath` is raw functional context with its own
 *    explicit character budget (`UI_OPEN_FAILURE_TARGET_MAX_CHARS`). It is never
 *    sent through the external-reason sanitizer, which would swallow local paths
 *    containing spaces/apostrophes/@ and make a direct-link failure unreadable;
 *    only extreme targets are middle-elided (identifying head + filename tail);
 *  - the mapping `origin` (the user's own clicked Linux path, its mapped
 *    Windows path and the "adjust the mapping" guidance) is raw functional
 *    context and is reserved BEFORE the external reason. Ordinary paths keep
 *    the origin whole; only extreme paths are bounded separately (middle
 *    elision keeps the identifying head AND the file-name tail of each path);
 *  - only the external `reason` is handed to `sanitizeUiError(reason, budget)`,
 *    which always redacts credentials/emails/foreign paths first and truncates
 *    last inside the remaining budget.
 * The final assembled notice is therefore strictly <= 1000 chars, and a direct
 * link always retains its own target even when the OS error is redacted.
 */
const UI_PATH_TRUNCATION_MARKER = '…[truncated]';
const UI_MAX_ORIGIN_CHARS = 700;
const UI_OPEN_FAILURE_TARGET_MAX_CHARS = 260;
const UI_OPEN_FAILURE_ORIGIN_MAX_CHARS = 560;
const UI_OPEN_FAILURE_TITLE_LINE = '无法用系统默认程序打开\n';
const UI_OPEN_FAILURE_TARGET_PREFIX = '目标路径：';
const UI_LOCATE_FAILURE_TITLE_LINE = '无法在文件管理器中定位\n';
const UI_LOCATE_FAILURE_DETAIL_PREFIX = '目录或文件不存在，或无法访问（';
const UI_MAPPING_ORIGIN_PREFIX = '\n\n链接中的 Linux 路径 ';
const UI_MAPPING_ORIGIN_MIDDLE = ' 按“Linux 路径映射”设置换算为 ';
const UI_MAPPING_ORIGIN_SUFFIX = '；如果本机位置不同，请在设置中调整映射。';

/** Bounded display truncation of one already-safe functional path: keep head and tail, marker counted inside. */
function boundPathMiddle(value: string, maxLength: number): string {
  const text = String(value);
  if (text.length <= maxLength) return text;
  if (maxLength <= 0) return '';
  if (maxLength <= UI_PATH_TRUNCATION_MARKER.length) return text.slice(0, maxLength);
  const keep = maxLength - UI_PATH_TRUNCATION_MARKER.length;
  const head = Math.ceil(keep / 2);
  const tail = keep - head;
  return text.slice(0, head) + UI_PATH_TRUNCATION_MARKER + (tail > 0 ? text.slice(text.length - tail) : '');
}

/** Raw mapping explanation (user's own functional context, intentionally not re-redacted). */
function rawMappingOrigin(linuxPath: string, mappedPath: string): string {
  return `${UI_MAPPING_ORIGIN_PREFIX}${linuxPath}${UI_MAPPING_ORIGIN_MIDDLE}${mappedPath}${UI_MAPPING_ORIGIN_SUFFIX}`;
}

/**
 * Reserve the complete origin when it fits the origin budget. Only when the
 * two functional paths are extreme is each path bounded separately (head+tail)
 * while the full guidance sentence stays intact; heading/path/mid/fixed suffix
 * lengths are accounted for exactly, so the result never exceeds maxChars.
 */
function boundMappingOrigin(linuxPath: string, mappedPath: string, maxChars: number = UI_MAX_ORIGIN_CHARS): string {
  const raw = rawMappingOrigin(linuxPath, mappedPath);
  if (raw.length <= maxChars) return raw;
  const fixed = UI_MAPPING_ORIGIN_PREFIX.length + UI_MAPPING_ORIGIN_MIDDLE.length + UI_MAPPING_ORIGIN_SUFFIX.length;
  const available = Math.max(0, maxChars - fixed);
  if (available === 0) return boundUiText(`${UI_MAPPING_ORIGIN_PREFIX}${UI_MAPPING_ORIGIN_MIDDLE}${UI_MAPPING_ORIGIN_SUFFIX}`, maxChars);
  const fair = Math.floor(available / 2);
  let linuxCap: number;
  let mappedCap: number;
  if (linuxPath.length <= fair) {
    linuxCap = linuxPath.length;
    mappedCap = Math.min(mappedPath.length, available - linuxCap);
  } else if (mappedPath.length <= fair) {
    mappedCap = mappedPath.length;
    linuxCap = Math.min(linuxPath.length, available - mappedCap);
  } else {
    linuxCap = fair;
    mappedCap = available - fair;
  }
  const origin = rawMappingOrigin(boundPathMiddle(linuxPath, linuxCap), boundPathMiddle(mappedPath, mappedCap));
  return origin.length <= maxChars ? origin : boundUiText(origin, maxChars);
}

/**
 * Fixed title + bounded raw literal target + redacted external reason +
 * reserved mapping origin. Only `reason` ever reaches the sanitizer.
 */
function buildOpenFailureNotice(reason: string, targetPath: string, linuxPath: string | null): string {
  const targetLine = `${UI_OPEN_FAILURE_TARGET_PREFIX}${boundPathMiddle(targetPath, UI_OPEN_FAILURE_TARGET_MAX_CHARS)}\n`;
  const origin = linuxPath ? boundMappingOrigin(linuxPath, targetPath, UI_OPEN_FAILURE_ORIGIN_MAX_CHARS) : '';
  const reasonBudget = Math.max(0, MAX_UI_MESSAGE_CHARS - UI_OPEN_FAILURE_TITLE_LINE.length - targetLine.length - origin.length);
  const reasonText = sanitizeUiError(reason, reasonBudget);
  return boundUiText(`${UI_OPEN_FAILURE_TITLE_LINE}${targetLine}${reasonText}${origin}`, MAX_UI_MESSAGE_CHARS);
}

/** Ctrl+click missing target: fixed title/code + bounded functional target path + reserved mapping origin. */
function buildLocateFailureNotice(code: string, targetPath: string, linuxPath: string | null): string {
  const titleAndCode = `${UI_LOCATE_FAILURE_TITLE_LINE}${UI_LOCATE_FAILURE_DETAIL_PREFIX}${code}）：`;
  const origin = linuxPath ? boundMappingOrigin(linuxPath, targetPath) : '';
  const pathBudget = Math.max(0, MAX_UI_MESSAGE_CHARS - titleAndCode.length - origin.length);
  return boundUiText(`${titleAndCode}${boundPathMiddle(targetPath, pathBudget)}${origin}`, MAX_UI_MESSAGE_CHARS);
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Bounds `work` by `ms`. When the optional lifetime `signal` aborts, the timer
 * is cleared at once and the wait rejects immediately: the caller stops
 * waiting for `work` (which keeps running) instead of holding a timer until
 * the bound would have expired. The three-argument form is unchanged.
 */
function withTimeout<T>(work: Promise<T>, ms: number, message: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    // `work` was already started by the caller; keep a late rejection handled.
    work.catch(() => {});
    return Promise.reject(new Error(message));
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (action: () => void) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
      signal?.removeEventListener("abort", onAbort);
      action();
    };
    const onAbort = () => settle(() => reject(new Error(message)));
    timer = setTimeout(() => settle(() => reject(new Error(message))), ms);
    signal?.addEventListener("abort", onAbort, { once: true });
    work.then(
      (value) => settle(() => resolve(value)),
      (reason) => settle(() => reject(reason)),
    );
  });
}

/**
 * Waits for an injected retry sleep, but stops waiting as soon as the lifetime
 * signal aborts, even if the injected sleep itself ignores the abort. A late
 * settlement of the original sleep is then ignored.
 */
function waitForRetry(sleep: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (!signal) return sleep;
  if (signal.aborted) {
    sleep.catch(() => {});
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let settled = false;
    function finish() {
      if (settled) return;
      settled = true;
      signal!.removeEventListener("abort", onAbort);
      resolve();
    }
    function onAbort() { finish(); }
    signal.addEventListener("abort", onAbort, { once: true });
    sleep.then(finish, finish);
  });
}

/** A link inside the rendered message area is content from a conversation, not app navigation. */
export function isMessageLink(anchor: DomElement, selector: string = DEFAULT_MESSAGE_LINK_SELECTOR): boolean {
  return Boolean(anchor.closest?.(selector));
}

export type IdentityOptions = {
  invoke: (command: string) => Promise<unknown>;
  getDaemonIdentity: () => Promise<{ serverId: string }>;
  timeoutMs: number;
  retryDelaysMs: readonly number[];
  sleep: (ms: number) => Promise<void>;
  /** Stops retrying; a lookup that settles afterwards is ignored. */
  isCancelled: () => boolean;
  /**
   * Lifetime abort: when it fires, pending bounded lookups and the retry sleep
   * stop waiting at once and the loop returns `query-failed`. Optional so the
   * poll-only `isCancelled` contract keeps working for existing callers.
   */
  signal?: AbortSignal;
  /**
   * Called once when a bounded round ends without both ids, classifying why:
   * the bridge never answered (`desktop-bridge-failed`), the bridge answered but
   * the local daemon has no id yet (`daemon-not-ready`, the startup window), or
   * the installation's own daemon identity lookup never answered
   * (`daemon-identity-failed`). The context carries where the failure happened.
   */
  onQueryFailed?: (reason: IdentityFailureReason, context: IdentityFailureContext) => void;
};

/** Which side of the identity confirmation never produced a usable id. */
export type IdentityFailureReason = "desktop-bridge-failed" | "daemon-not-ready" | "daemon-identity-failed";

/** Structural facts about the failed round: where it happened and what was last seen. */
export type IdentityFailureContext = {
  /** True when desktop_daemon_status ever resolved (even with a blank id). */
  desktopResponsive: boolean;
  /** Last `status` field the bridge reported (stopped / errored / running / …). */
  desktopStatus?: string;
  /** Last `hostname` field the bridge reported: the desktop machine of the failure. */
  desktopHostname?: string;
  /** The desktop daemon's serverId, once known. */
  desktopServerId?: string;
  /** The installation's own daemon serverId, once known. */
  installationHostId?: string;
};

function serverIdOf(value: unknown): string | null {
  const id = value && typeof value === "object" && "serverId" in value ? value.serverId : null;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

function stringFieldOf(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== "object" || !(key in value)) return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.trim() ? field.trim() : undefined;
}

/**
 * Outcome of the local-identity confirmation:
 * - `match`: both ids are known and equal; this installation may mount.
 * - `mismatch`: both ids are known and different; this installation belongs
 *   to a remote host. That is the normal multi-host case, not a failure.
 * - `query-failed`: the bounded lookups never yielded both ids (or the
 *   plugin was unloaded while they were in flight).
 */
export type IdentityConfirmation = "match" | "mismatch" | "query-failed";

/**
 * Confirms that this installation's daemon is the desktop's own daemon.
 *
 * Both ids can be missing while the daemon is still starting, and either
 * lookup can hang. Every attempt is bounded by `timeoutMs` and repeated after
 * each delay in `retryDelaysMs`. Once both ids are known the answer is
 * final: equal ids match, different ids mean this installation belongs to a
 * remote host and must never mount. Returns `query-failed` when the lookups
 * never yielded both ids within the bounded attempts.
 */
export async function confirmLocalIdentity(options: IdentityOptions): Promise<IdentityConfirmation> {
  let nativeEverKnown = false;
  let installationEverKnown = false;
  let desktopEverResponded = false;
  let lastDesktopPayload: unknown;
  let lastNativeId: string | null = null;
  let lastInstallationId: string | null = null;
  const cancelled = () => Boolean(options.signal?.aborted) || options.isCancelled();
  // Each side settles on its own so a failure of one never hides a success of
  // the other; a hanging or failing lookup is indistinguishable from "not
  // ready yet" and simply yields no id for this attempt.
  const settle = async (work: () => Promise<unknown>): Promise<unknown> => {
    if (cancelled()) return undefined;
    try {
      return await withTimeout(work(), options.timeoutMs, "identity lookup timed out", options.signal);
    } catch {
      return undefined;
    }
  };
  for (let attempt = 0; ; attempt += 1) {
    // Unloading while the previous retry was sleeping must end the loop here:
    // a disposed installation never starts another round of desktop/host lookups.
    if (cancelled()) return "query-failed";
    const [native, installation] = await Promise.all([
      settle(() => options.invoke("desktop_daemon_status")),
      settle(() => options.getDaemonIdentity()),
    ]);
    if (cancelled()) return "query-failed";
    if (native !== undefined) { desktopEverResponded = true; lastDesktopPayload = native; }
    const localId = serverIdOf(native);
    const installationId = serverIdOf(installation);
    if (localId) { nativeEverKnown = true; lastNativeId = localId; }
    if (installationId) { installationEverKnown = true; lastInstallationId = installationId; }
    if (localId && installationId) return localId === installationId ? "match" : "mismatch";
    if (cancelled()) return "query-failed";
    if (attempt >= options.retryDelaysMs.length) {
      // The bridge takes precedence: without a usable desktop answer nothing
      // can be confirmed, even if the identity lookup also failed. A bridge
      // that ANSWERED with no id means the local daemon is not ready yet
      // (stopped / starting / errored) — distinct from a bridge that never
      // answered at all (27B, 26B §2).
      const reason: IdentityFailureReason = !desktopEverResponded
        ? "desktop-bridge-failed"
        : !nativeEverKnown
          ? "daemon-not-ready"
          : "daemon-identity-failed";
      options.onQueryFailed?.(reason, {
        desktopResponsive: desktopEverResponded,
        ...(stringFieldOf(lastDesktopPayload, "status") ? { desktopStatus: stringFieldOf(lastDesktopPayload, "status") } : {}),
        ...(stringFieldOf(lastDesktopPayload, "hostname") ? { desktopHostname: stringFieldOf(lastDesktopPayload, "hostname") } : {}),
        ...(lastNativeId ? { desktopServerId: lastNativeId } : {}),
        ...(lastInstallationId ? { installationHostId: lastInstallationId } : {}),
      });
      return "query-failed";
    }
    await waitForRetry(options.sleep(options.retryDelaysMs[attempt]!), options.signal);
    // The sleep may have ended because the plugin was unloaded: never re-enter
    // the lookup loop after a cancelled wait.
    if (cancelled()) return "query-failed";
  }
}

/**
 * Desktop-only integration: web/mobile clients without the desktop bridge never
 * register a handler. The surface is injected, so this file has no DOM globals.
 */
export function installClickExplorer(actions: ClickExplorerActions, surface: Surface | undefined): () => void {
  if (!surface?.desktop || surface.desktop.platform !== "win32") return () => {};
  const { document: doc, desktop, showError, confirm, replayClick } = surface;
  let active = true;
  let busy = false;
  /** The link whose open is in flight; a repeat click on it is a double click. */
  let inFlight: DomElement | null = null;
  let listening = false;
  let mappings: readonly PathMapping[] = [];
  const stops: (() => void)[] = [];
  const timeoutMs = surface.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
  const messageLinkSelector = surface.messageLinkSelector ?? DEFAULT_MESSAGE_LINK_SELECTOR;
  const warn = surface.warn ?? ((message: string) => console.warn(message));
  const debug = surface.debug ?? ((message: string) => console.debug(message));
  const roundDelays = surface.identityRoundDelaysMs ?? DEFAULT_IDENTITY_ROUND_DELAYS_MS;
  const persistentReportRounds = surface.persistentReportRounds ?? PERSISTENT_REPORT_ROUNDS;
  const notReadyReportRounds = surface.notReadyReportRounds ?? NOT_READY_REPORT_ROUNDS;
  /** Lifetime signal: cleanup aborts retry sleeps and every bounded wait at once. */
  const disposeAbort = new AbortController();
  let roundTimer: ReturnType<typeof setTimeout> | undefined;
  /** Consecutive daemon-not-ready rounds (kept separate from persistentFailures). */
  let notReadyRounds = 0;
  /** Consecutive bridge/identity failure rounds (daemon-not-ready never counts). */
  let persistentFailures = 0;
  /** Settings screen already registered by a persistent-failure or invoke-missing path. */
  let settingsOnlyRegistered = false;
  /** Stop of the settings-only contribution, tracked so a later remote mismatch can revoke it. */
  let settingsOnlyStop: (() => void) | undefined;
  /** One report per reason per installation: retries and remounts never spam the host log. */
  const reportedReasons = new Set<DesktopDiagnostic["reason"]>();
  const report = (diagnostic: DesktopDiagnostic) => {
    if (reportedReasons.has(diagnostic.reason)) return;
    reportedReasons.add(diagnostic.reason);
    actions.reportDiagnostic?.({
      ...diagnostic,
      ...(actions.appInstanceId ? { appInstanceId: actions.appInstanceId } : {}),
    });
  };
  /** Where the failure happened: installation host + desktop machine/daemon (27B). */
  const contextFields = (ctx: IdentityFailureContext) => ({
    ...(ctx.installationHostId ? { installationHostId: ctx.installationHostId } : {}),
    ...(ctx.desktopServerId ? { desktopServerId: ctx.desktopServerId } : {}),
    ...(ctx.desktopHostname ? { desktopHostname: ctx.desktopHostname } : {}),
    ...(ctx.desktopStatus ? { desktopStatus: ctx.desktopStatus } : {}),
  });
  const timeoutMessage = () => `操作超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应）`;
  /** One backend RPC is bounded; a human confirmation is deliberately not. */
  const timed = <T>(work: Promise<T>): Promise<T> => withTimeout(work, timeoutMs, timeoutMessage(), disposeAbort.signal);

  /**
   * One click's work. Timing out or unloading only stops the waiting; the
   * underlying calls keep running. A voided operation is therefore checked
   * after every `await`, so a late answer never opens, reveals or replays.
   */
  type Operation = { live: boolean };
  const isLive = (operation: Operation) => operation.live && active;

  const reveal = async (operation: Operation, resolved: ResolvedPath) => {
    if (!resolved.exists) return;
    const editor = desktop.editor;
    if (!editor) throw new Error("当前桌面端没有可用的文件管理器。");
    const targets = await timed(editor.listTargets());
    const target = targets.find((item) => item.kind === "file-manager");
    if (!isLive(operation)) return;
    if (!target) throw new Error("当前桌面端没有可用的文件管理器。");
    await timed(editor.openTarget({
      editorId: target.id,
      workspacePath: resolved.directory,
      ...(resolved.kind === "file" ? { filePath: resolved.path } : {}),
    }));
  };

  const open = async (
    operation: Operation,
    event: DomClickEvent,
    anchor: DomElement,
    path: string,
    linuxPath: string | null,
  ) => {
    const resolved = await timed(actions.resolvePath(path));
    if (!isLive(operation)) return;
    if (!resolved.exists) {
      if (!event.ctrlKey) {
        // currentTarget is null once dispatch ends, so replay the captured anchor.
        replayClick(anchor);
        return;
      }
      // D146-N ruling: this notice contains no external error.message — only the
      // user's own clicked/mapped target path and the structured code. Those are
      // visible functional context on the local desktop surface (the same paths
      // are already on screen in the clicked link), so they stay raw; hiding them
      // made the mapping impossible to debug from the prompt.
      // 228-B / CCE-F3: title/code + origin are reserved first; an extreme target
      // path is bounded on its own (head+tail) so the mapping context survives.
      showError(buildLocateFailureNotice(resolved.code, resolved.path, linuxPath));
      return;
    }
    if (event.ctrlKey) {
      await reveal(operation, resolved);
      return;
    }
    if (!isReadyResolvedPath(resolved)) throw new Error(INVALID_TARGET_RESPONSE);
    if (resolved.decision === "confirm") {
      // Human confirmation is deliberately not on the RPC timeout clock.
      const accepted = await confirm(formatConsentPrompt({ path: resolved.path, realPath: resolved.realPath }));
      if (!accepted) return;
      if (!isLive(operation)) return;
      const confirmedTarget = resolved.realPath ?? resolved.path;
      await timed(actions.openPath(resolved.path, confirmedTarget));
      return;
    }
    if (!isLive(operation)) return;
    await timed(actions.openPath(resolved.path));
  };

  const click = (event: DomClickEvent) => {
    if (!event.isTrusted || event.button !== 0 || event.altKey || event.metaKey || event.shiftKey) return;
    const anchor = (event.target as DomElement | null | undefined)?.closest?.("a[href]") ?? null;
    // Linux mappings only translate conversation content. A site-relative
    // link elsewhere in the app may start with the same prefix and must stay
    // with the app's own routing; drive and file:/// links work everywhere.
    const target = anchor && parseLinkTarget(
      anchor.getAttribute("href") ?? "",
      isMessageLink(anchor, messageLinkSelector) ? mappings : [],
    );
    if (!anchor || !target) return;
    if (busy) {
      // Swallow only a repeat click on the link still opening (a double click).
      // A different link is left to Paseo instead of being dropped silently.
      if (anchor === inFlight) { event.preventDefault(); event.stopImmediatePropagation(); }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    busy = true;
    inFlight = anchor;
    const operation: Operation = { live: true };
    void (async () => {
      try {
        // Every backend call above is individually bounded; the human
        // confirmation in `open` intentionally is not.
        await open(operation, event, anchor, target.path, target.linuxPath);
      } catch (error) {
        // The wait is over: whatever this operation still returns is ignored.
        operation.live = false;
        if (!active) return;
        const reason = error instanceof Error ? error.message : String(error);
        // D146-N ruling + R139 / C1: only the EXTERNAL error reason goes through
        // the sanitizer. The clicked literal `target.path` has its own raw,
        // bounded target line (direct links have no mapping origin), and a
        // mapped link's Linux/Windows pair stays in `origin`. Title, target and
        // origin are reserved first; the external reason is redacted-then-
        // truncated inside the remaining budget, so a verbose/credentialed OS
        // error can never erase the path the user clicked.
        showError(buildOpenFailureNotice(reason, target.path, target.linuxPath));
      } finally { busy = false; inFlight = null; }
    })();
  };
  const mount = () => {
    if (!active || listening) return;
    doc.addEventListener("click", click, true);
    listening = true;
    if (actions.watchMappings) stops.push(actions.watchMappings((next) => { mappings = next; }));
    if (actions.registerLocalUi) stops.push(actions.registerLocalUi());
    if (actions.registerSettingsScreen && !settingsOnlyRegistered) stops.push(actions.registerSettingsScreen());
  };
  /** Settings-only registration for a failed LOCAL bridge; never for a remote `mismatch`. */
  const registerSettingsOnly = () => {
    if (!active || settingsOnlyRegistered) return;
    settingsOnlyRegistered = true;
    if (actions.registerSettingsScreen) {
      const stop = actions.registerSettingsScreen();
      settingsOnlyStop = stop;
      stops.push(stop);
    }
  };
  /**
   * CCE-02: a settings-only screen kept during a persistent local-bridge
   * outage must disappear once the bridge recovers and proves this
   * installation belongs to a remote daemon. Its stop is removed from the
   * lifetime list so the final cleanup never calls it a second time.
   */
  const revokeSettingsOnly = () => {
    if (!settingsOnlyRegistered) return;
    settingsOnlyRegistered = false;
    const stop = settingsOnlyStop;
    settingsOnlyStop = undefined;
    if (!stop) return;
    const index = stops.indexOf(stop);
    if (index >= 0) stops.splice(index, 1);
    stop();
  };
  const identityInvoke = desktop.invoke;
  const identityTimeoutMs = surface.identityTimeoutMs ?? DEFAULT_IDENTITY_TIMEOUT_MS;
  const identityRetryDelaysMs = surface.identityRetryDelaysMs ?? DEFAULT_IDENTITY_RETRY_DELAYS_MS;
  const identitySleep = surface.sleep ?? ((ms: number) => defaultSleep(ms, disposeAbort.signal));
  const scheduleRound = (round: number) => {
    if (!active) return;
    const delay = roundDelays.length
      ? roundDelays[Math.min(round, roundDelays.length - 1)]!
      : IDENTITY_ROUND_DELAY_CAP_MS;
    roundTimer = setTimeout(() => { roundTimer = undefined; void runRound(round + 1); },
      Math.min(delay, IDENTITY_ROUND_DELAY_CAP_MS));
  };
  /**
   * 27B (26B §2): one bounded confirmation round. A failed round is never a
   * permanent give-up — the daemon may simply not be ready yet, so the client
   * re-confirms with escalating delays until the identity resolves (match →
   * mount, mismatch → silent) or the plugin is unloaded.
   */
  async function runRound(round: number): Promise<void> {
    if (!active || !identityInvoke || !actions.getDaemonIdentity) return;
    const confirmation = await confirmLocalIdentity({
      invoke: identityInvoke,
      getDaemonIdentity: actions.getDaemonIdentity,
      timeoutMs: identityTimeoutMs,
      retryDelaysMs: identityRetryDelaysMs,
      sleep: identitySleep,
      isCancelled: () => !active,
      signal: disposeAbort.signal,
      onQueryFailed: (failure, ctx) => {
        if (!active) return;
        if (failure === "daemon-not-ready") {
          // Startup window: the bridge answered but the local daemon has no id
          // yet. Normal, not an error: stay debug-only during the short grace
          // window so normal restart windows produce zero cross-host log noise,
          // then emit one informational report if still unready.
          notReadyRounds += 1;
          debug(`[ctrl-click-explorer] 本机守护进程尚未就绪（${ctx.desktopStatus ?? "状态未知"}，第 ${notReadyRounds} 轮），等待就绪后重新确认宿主身份`);
          if (notReadyRounds >= notReadyReportRounds) {
            report({
              reason: "daemon-not-ready",
              detail: `desktop daemon not ready (${ctx.desktopStatus ?? "no status"}); waiting for readiness and re-confirming`,
              ...contextFields(ctx),
            });
          }
          return;
        }
        persistentFailures += 1;
        if (persistentFailures < persistentReportRounds) {
          debug(`[ctrl-click-explorer] 宿主身份确认暂时失败（${failure}，第 ${persistentFailures} 轮），稍后重新确认`);
          return;
        }
        if (persistentFailures === persistentReportRounds) {
          // Persistent failure: report once with where it happened, keep the
          // settings page for a possibly-local bridge failure, and STILL keep
          // re-confirming so a later recovery mounts the takeover.
          if (failure === "desktop-bridge-failed") {
            warn("[ctrl-click-explorer] 未能确认本机宿主身份（桌面桥持续查询失败或超时），已暂时放弃接管本地文件链接；仍在后台重试，恢复后自动接管；Linux 路径映射设置页仍可用。");
            report({
              reason: "desktop-bridge-failed",
              detail: "desktop_daemon_status failed or timed out across persistent re-confirmation rounds",
              ...contextFields(ctx),
            });
            registerSettingsOnly();
          } else {
            warn("[ctrl-click-explorer] 未能确认本机宿主身份（安装宿主身份查询持续失败），仍在后台重试；重新加载插件可立即重试。");
            report({
              reason: "daemon-identity-failed",
              detail: "daemon identity lookup failed across persistent re-confirmation rounds",
              ...contextFields(ctx),
            });
          }
        }
      },
    });
    if (!active) return;
    if (confirmation === "match") {
      mount();
      // Plain left-click open works through the daemon RPC regardless; only
      // Ctrl+click reveal needs the editor capabilities. Report their absence once.
      const missingFields: string[] = [];
      if (typeof desktop.editor?.listTargets !== "function") missingFields.push("editor.listTargets");
      if (typeof desktop.editor?.openTarget !== "function") missingFields.push("editor.openTarget");
      if (missingFields.length > 0) {
        report({ reason: "bridge-editor-missing", missingFields, detail: "desktop bridge lacks file-manager capabilities; Ctrl+click reveal is unavailable, plain open still works" });
      }
      return;
    }
    if (confirmation === "mismatch") {
      // Normal remote case: silent and final. A settings-only screen that was
      // kept while the local bridge looked broken must not survive this proof.
      revokeSettingsOnly();
      return;
    }
    scheduleRound(round);
  }
  if (actions.getDaemonIdentity) {
    // Every connected daemon can contribute this plugin. A renderer-global click
    // listener must belong to the desktop's daemon, never whichever host loads first.
    if (!desktop.invoke) {
      // A win32 desktop bridge without invoke can never confirm the local
      // identity. Keep the settings screen so Linux mappings stay adjustable.
      warn("[ctrl-click-explorer] 未能确认本机宿主身份（桌面桥缺少 invoke 能力），已放弃接管本地文件链接；Linux 路径映射设置页仍可用，重新加载插件可重试。");
      report({ reason: "bridge-invoke-missing", missingFields: ["invoke"], detail: "win32 desktop bridge exposes no invoke; local identity cannot be confirmed" });
      registerSettingsOnly();
    } else {
      void runRound(0);
    }
  } else {
    mount();
  }
  return () => {
    active = false;
    disposeAbort.abort();
    if (roundTimer !== undefined) { clearTimeout(roundTimer); roundTimer = undefined; }
    if (listening) doc.removeEventListener("click", click, true);
    for (const stop of stops.splice(0)) stop();
  };
}
