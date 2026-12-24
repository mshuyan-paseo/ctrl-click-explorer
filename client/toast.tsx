import { useEffect } from "react";
import { useToast, type ToastApi } from "@getpaseo/plugin/client/ui";
import { boundUiText, sanitizeUiLogLine } from "../shared/ui-error.ts";

export type ToastBridge = {
  /** A component that renders nothing and captures the host toast API while mounted. */
  ToastBridge: () => null;
  /** Report a problem to the user; falls back to the console until the bridge is mounted. */
  show(message: string): void;
};

/**
 * `useToast` is a React hook, while the click gesture runs outside React. The
 * bridge component is mounted through a contribution that allows rendering
 * nothing (a composer pill item), so the gesture can show toasts without
 * touching any DOM or host internals.
 *
 * One bridge mounts per visible agent tab, and split panes unmount their tab
 * independently: a single `api` variable would be nulled by the first tab that
 * closes while other tabs are still on screen. `useToast()` may also return the
 * same host object for every mount, so each bridge is tracked by a unique token
 * instead of by API identity; closing a tab removes only its own entry.
 */
export function createToastBridge(): ToastBridge {
  const entries: Array<{ token: number; api: ToastApi }> = [];
  let tokenSeq = 0;
  function ToastBridge() {
    const toast = useToast();
    useEffect(() => {
      const token = ++tokenSeq;
      entries.push({ token, api: toast });
      return () => {
        const index = entries.findIndex((entry) => entry.token === token);
        if (index >= 0) entries.splice(index, 1);
      };
    }, [toast]);
    return null;
  }
  return {
    ToastBridge,
    show: (message) => {
      // D146-N ruling: the mounted host toast is the local UI exit. `message` is
      // already assembled by its only production caller (index.client's showError
      // surface, invoked only by gesture.ts): visible raw target/mapping paths +
      // external reasons the caller funneled itself. Do NOT re-redact it here or
      // the user's mapping paths become unreadable again. Any future caller that
      // wants to surface external error text must sanitize that text itself.
      // Oldest mounted tab first: stable while panes open and close.
      const [first] = entries;
      if (first) first.api.error(boundUiText(message));
      // No bridge: this is a LOG fallback, not the UI toast. Logs must stay free
      // of private paths/emails/credentials, so redact and bound the whole line.
      else console.warn(sanitizeUiLogLine(`[ctrl-click-explorer] ${String(message)}`));
    },
  };
}
