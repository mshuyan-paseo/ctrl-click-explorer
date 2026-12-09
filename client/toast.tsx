import { useEffect } from "react";
import { useToast, type ToastApi } from "@getpaseo/plugin/client/ui";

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
 */
export function createToastBridge(): ToastBridge {
  let api: ToastApi | null = null;
  function ToastBridge() {
    const toast = useToast();
    useEffect(() => {
      api = toast;
      return () => { if (api === toast) api = null; };
    }, [toast]);
    return null;
  }
  return {
    ToastBridge,
    show: (message) => {
      if (api) api.error(message);
      else console.warn(`[ctrl-click-explorer] ${message}`);
    },
  };
}
