import type { DomDocument, DomElement } from "./dom.ts";
import type { DesktopBridge, Surface } from "./gesture.ts";

// Web only. This module is evaluated inside the React Native bundle too, so it
// must not touch `window` or `document` at the top level; every access below is
// guarded and the module exports nothing that fails without a DOM.

type WebClickInit = { bubbles: boolean; cancelable: boolean; composed: boolean; view: unknown };
type WebDocument = DomDocument & { readonly defaultView: unknown };
type WebAnchor = DomElement & { dispatchEvent(event: unknown): boolean };
type WebWindow = {
  readonly document?: WebDocument;
  /** Missing outside a browser; `new MouseEvent` is how a click is replayed. */
  readonly MouseEvent?: new (type: string, init: WebClickInit) => unknown;
  confirm(message: string): boolean;
  paseoDesktop?: DesktopBridge;
};

function webWindow(): WebWindow | undefined {
  const root = globalThis as unknown as { window?: WebWindow };
  const candidate = root.window;
  if (!candidate || !candidate.document || typeof candidate.document.addEventListener !== "function") return undefined;
  return candidate;
}

/** Everything the gesture needs from a browser page except how errors are shown. */
export function webSurface(): Omit<Surface, "showError"> | undefined {
  const win = webWindow();
  if (!win) return undefined;
  const doc = win.document!;
  const desktop = win.paseoDesktop;
  return {
    document: doc,
    desktop,
    confirm: async (message) => {
      if (desktop?.dialog?.ask) {
        return desktop.dialog.ask(message, {
          kind: "warning",
          title: "用默认程序打开",
          okLabel: "打开",
          cancelLabel: "取消",
        });
      }
      return win.confirm(message);
    },
    replayClick: (anchor) => {
      if (!anchor.isConnected || !win.MouseEvent) return;
      (anchor as WebAnchor).dispatchEvent(new win.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: doc.defaultView,
      }));
    },
  };
}
