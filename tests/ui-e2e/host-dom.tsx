/**
 * Faithful DOM host doubles for the real-browser UI gate (dispatch 82-B2, G5).
 *
 * PROVENANCE / VERSION: rendered semantics were first verified against the
 * installed Paseo 0.22.1 desktop web bundle
 * (D:\software\Paseo\resources\app-dist\_expo\static\js\web); they are carried
 * forward for the current 0.22.4 baseline, whose real app-dist bundle still
 * renders `data-message-id` on every chat row (audit-205-c §1.3):
 *  - PageLayout: container {flex:1, backgroundColor:surface0}; ScrollView {flex:1}
 *    carrying the passed testID (settings-detail-scroll-body); content
 *    {padding:spacing[4], paddingTop:spacing[6], width:100%, maxWidth:720 (default)
 *    / 1080 (wide), alignSelf:center}. Header row above the scroll body.
 *  - SettingsCard: Children.toArray over DIRECT children, one wrapper View per
 *    child, rowBorder on all but the first (same semantics as the repo's
 *    scripts/ui-structure/ui-doubles.tsx provenance header; historical
 *    0.22.1 re-check, retained for the 0.22.4 baseline).
 *  - SettingsInput: host FormTextInput is UNCONTROLLED (initialValue), exposes
 *    focus/blur/getText/replaceText; replaceText sets the native value WITHOUT
 *    firing onChangeText (host bundle replaceText implementation).
 *  - SettingsAction: host Button variant outline carrying actionLabel.
 *  - Row error text renders with accessibilityRole="alert" (host rowError).
 *
 * These doubles render REAL DOM through react-dom so the gate gets real layout,
 * real trusted click events and real pixel measurements. They are aliased over
 * `@getpaseo/plugin`, `/client` and `/client/ui` by the esbuild fixture bundle;
 * the plugin's own client code runs UNMODIFIED.
 */
import {
  Children,
  createElement,
  forwardRef,
  isValidElement,
  useImperativeHandle,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

// ---------------------------------------------------------------------------
// Fixture root state (shared with the driver through window.fixture)
// ---------------------------------------------------------------------------

export type ToastEntry = { id: number; message: string; variant: string };

class Emitter {
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  emit() { for (const listener of [...this.listeners]) listener(); }
}

export const fixture = {
  rpcCalls: [] as { name: string; input: unknown }[],
  rpcImpls: new Map<string, (input: any) => unknown>(),
  toasts: [] as ToastEntry[],
  toastEmitter: new Emitter(),
  settingsStores: new Map<string, SettingsStore>(),
  settingsEmitter: new Emitter(),
  subscriptionHandlers: new Map<string, Set<(event: any) => void>>(),
  screens: new Map<string, (props: any) => ReactNode>(),
  pills: new Map<string, (props: any) => ReactNode>(),
  hostClicks: [] as { href: string | null; isTrusted: boolean; button: number }[],
  nextSaveError: null as string | null,
  forceNextConflict: false,
  revisionSeq: 0,
};
(globalThis as any).window.fixture = fixture;

let toastSeq = 0;
export const toastApi = {
  show(message: string, options?: { variant?: string }) {
    fixture.toasts = [...fixture.toasts, { id: ++toastSeq, message, variant: options?.variant ?? "default" }];
    fixture.toastEmitter.emit();
  },
  error(message: string) {
    fixture.toasts = [...fixture.toasts, { id: ++toastSeq, message, variant: "error" }];
    fixture.toastEmitter.emit();
  },
};
export function useToast() { return toastApi; }

/** Visible notification bar double: the host renders toasts outside the panel. */
export function ToastHost() {
  const toasts = useSyncExternalStore(fixture.toastEmitter.subscribe, () => fixture.toasts);
  return (
    <div data-toast-host style={{ position: "fixed", right: 16, bottom: 16, left: 16, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, zIndex: 900, pointerEvents: "none" }}>
      {toasts.map((toast) => (
        <div key={toast.id} role="alert" data-toast-variant={toast.variant}
          style={{ boxSizing: "border-box", minWidth: 0, maxWidth: "min(420px, 100%)", padding: "10px 14px", borderRadius: 8, backgroundColor: toast.variant === "error" ? "#fdecea" : "#e8f5e9", color: "#222", border: "1px solid #ccc", whiteSpace: "pre-wrap", overflowWrap: "anywhere", wordBreak: "break-word" }}>
          {toast.message}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// @getpaseo/plugin root entry (mirrors dist validation of the installed SDK)
// ---------------------------------------------------------------------------

const RPC_NAME = /^[a-z][a-z0-9._-]*$/;
export function defineRpc(definition: any) {
  const name = definition.name.trim();
  if (!RPC_NAME.test(name)) throw new Error(`Invalid plugin RPC method: ${definition.name}`);
  return { ...definition, name };
}
export function defineSubscription(definition: any) {
  const name = definition.name.trim();
  if (!RPC_NAME.test(name)) throw new Error(`Invalid plugin subscription: ${definition.name}`);
  return { ...definition, name };
}
export function defineSettings(definition: any) {
  if (!/^[a-z][a-z0-9_-]*$/.test(definition.id)) throw new Error("Invalid settings ID");
  if (definition.scope !== "host" && definition.scope !== "device") throw new Error("Invalid settings scope");
  if (!Number.isSafeInteger(definition.version) || definition.version < 1) throw new Error("Invalid settings version");
  return definition;
}

// ---------------------------------------------------------------------------
// useSettings: faithful reactive settings document store
// ---------------------------------------------------------------------------

export class SettingsStore {
  status: "loading" | "ready" | "error" | "invalid" = "loading";
  values: any = null;
  revision = "";
  error: string | null = null;
  saving = false;
  saveError: string | null = null;
  private defaults: any;
  private snap: any;
  constructor(private def: any) {
    this.defaults = def.schema.parse({});
    this.rebuild();
  }
  private rebuild() {
    this.snap = {
      status: this.status,
      ...(this.status === "ready" ? { values: this.values, revision: this.revision } : {}),
      ...(this.status === "invalid" || this.status === "error" ? { error: this.error ?? "", revision: this.revision } : {}),
      saving: this.saving,
      saveError: this.saveError,
      save: this.save,
      reset: this.reset,
      reload: this.reload,
    };
  }
  private changed() { this.rebuild(); fixture.settingsEmitter.emit(); }
  subscribe = (listener: () => void) => {
    const off = fixture.settingsEmitter.subscribe(listener);
    return off;
  };
  getSnapshot = () => this.snap;
  load() {
    this.values = this.defaults;
    this.revision = `r${++fixture.revisionSeq}`;
    this.status = "ready";
    this.error = null;
    this.changed();
  }
  save = async (values: any, revision: string): Promise<boolean> => {
    if (fixture.forceNextConflict || revision !== this.revision) {
      // Conflict without a host reason: the plugin shows its generic hint.
      fixture.forceNextConflict = false;
      this.saveError = null;
      this.changed();
      return false;
    }
    if (fixture.nextSaveError) {
      const reason = fixture.nextSaveError;
      fixture.nextSaveError = null;
      this.saving = true;
      this.saveError = null;
      this.changed();
      this.saveError = reason;
      this.saving = false;
      this.changed();
      return false;
    }
    this.saving = true;
    this.saveError = null;
    this.changed();
    try {
      const parsed = this.def.schema.parse(values);
      this.values = parsed;
      this.revision = `r${++fixture.revisionSeq}`;
      this.status = "ready";
      return true;
    } catch (error) {
      this.saveError = error instanceof Error ? error.message : String(error);
      return false;
    } finally {
      this.saving = false;
      this.changed();
    }
  };
  reset = async (): Promise<boolean> => {
    this.values = this.defaults;
    this.revision = `r${++fixture.revisionSeq}`;
    this.status = "ready";
    this.saveError = null;
    this.changed();
    return true;
  };
  reload = async (): Promise<void> => { this.load(); };
}

export function useSettings(definition: any) {
  let store = fixture.settingsStores.get(definition.id);
  if (!store) {
    store = new SettingsStore(definition);
    fixture.settingsStores.set(definition.id, store);
    // The host reads the persisted document asynchronously after mount.
    setTimeout(() => store!.load(), 0);
  }
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

// ---------------------------------------------------------------------------
// Settings UI doubles (real DOM, host slot semantics)
// ---------------------------------------------------------------------------

const BORDER = "1px solid #d7d7d7";

export function SettingsSection({ title, info, children, testID }: { title: string; info?: ReactNode; trailing?: ReactNode; children?: ReactNode; testID?: string }) {
  return (
    <section data-testid={testID} data-settings-section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div data-section-header style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 8 }}>
        <span style={{ fontWeight: 600, fontSize: 15 }}>{title}</span>
        {info != null ? <span data-section-info style={{ color: "#666", fontSize: 12 }}>{info}</span> : null}
      </div>
      {children}
    </section>
  );
}
export const SettingsGroup = SettingsSection;

export function SettingsCard({ children, testID }: { children?: ReactNode; testID?: string }) {
  return (
    <div data-testid={testID} data-settings-card style={{ display: "flex", flexDirection: "column", border: BORDER, borderRadius: 10, backgroundColor: "#fff" }}>
      {Children.toArray(children).map((child, index) => (
        <div key={isValidElement(child) ? child.key : index} data-card-slot style={{ padding: "10px 14px", ...(index ? { borderTop: BORDER } : {}) }}>
          {child}
        </div>
      ))}
    </div>
  );
}

function RowShell({ label, hint, error, children, testID }: { label?: string; hint?: string; error?: string | null; children?: ReactNode; testID?: string }) {
  return (
    <div data-testid={testID} data-settings-row style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
      <div data-row-label style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        {label ? <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span> : null}
        {hint ? <span data-row-hint style={{ fontSize: 12, color: "#666" }}>{hint}</span> : null}
        {error ? <span role="alert" data-row-error style={{ fontSize: 12, color: "#c62828" }}>{error}</span> : null}
      </div>
      {children != null ? <div data-row-control style={{ flexShrink: 1, maxWidth: "100%" }}>{children}</div> : null}
    </div>
  );
}

export function SettingsRow(props: { label: string; hint?: string; error?: string | null; children?: ReactNode; testID?: string }) {
  return <RowShell {...props} />;
}

export const SettingsInput = forwardRef(function SettingsInput(
  { label, hint, error, initialValue, onChangeText, placeholder, disabled, secureTextEntry, testID }: any,
  ref: any,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    blur: () => inputRef.current?.blur(),
    getText: () => inputRef.current?.value ?? "",
    // Host replaceText sets the native value WITHOUT firing onChangeText.
    replaceText: (text: string) => { if (inputRef.current) inputRef.current.value = text; },
  }), []);
  return (
    <RowShell label={label} hint={hint} error={error} testID={testID}>
      <input
        ref={inputRef}
        aria-label={label}
        type={secureTextEntry ? "password" : "text"}
        defaultValue={initialValue ?? ""}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChangeText?.(event.target.value)}
        style={{ boxSizing: "border-box", width: 260, maxWidth: "100%", padding: "6px 10px", fontSize: 13, border: BORDER, borderRadius: 6 }}
      />
    </RowShell>
  );
});

export function SettingsAction({ label, hint, error, actionLabel, onPress, disabled, testID }: any) {
  return (
    <RowShell label={label} hint={hint} error={error} testID={testID}>
      <button type="button" aria-label={actionLabel} disabled={disabled} onClick={() => onPress?.()}
        style={{ padding: "6px 14px", fontSize: 13, border: BORDER, borderRadius: 6, backgroundColor: "#fafafa", cursor: disabled ? "default" : "pointer" }}>
        {actionLabel}
      </button>
    </RowShell>
  );
}

export function Loading() {
  return <div role="status" data-loading style={{ flex: 1, minHeight: 120, display: "flex", alignItems: "center", justifyContent: "center", color: "#666" }}>加载中…</div>;
}

// ---------------------------------------------------------------------------
// Host PageLayout shell (0.22.4 baseline contract, see provenance header)
// ---------------------------------------------------------------------------

export function PageLayout({ title, testID, children, width = "default" }: { title?: string; testID?: string; children?: ReactNode; width?: "default" | "wide" }) {
  return (
    <div data-page-layout style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", backgroundColor: "#ffffff" }}>
      <div data-page-header style={{ padding: "12px 16px", borderBottom: "1px solid #e3e3e3", fontWeight: 600 }}>{title}</div>
      <div data-scroll-body data-testid={testID} style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div data-page-content style={{ boxSizing: "border-box", padding: 16, paddingTop: 24, width: "100%", maxWidth: width === "wide" ? 1080 : 720, margin: "0 auto" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

export { createElement };
