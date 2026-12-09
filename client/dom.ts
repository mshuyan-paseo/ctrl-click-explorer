/**
 * The few DOM members the click gesture relies on, declared by hand so the
 * plugin compiles without `lib.dom` and the gesture code stays loadable in the
 * React Native bundle. Real elements satisfy these shapes on the web.
 */
export type DomElement = {
  closest?(selector: string): DomElement | null;
  getAttribute(name: string): string | null;
  readonly isConnected: boolean;
};

export type DomClickEvent = {
  readonly isTrusted: boolean;
  readonly button: number;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly target: unknown;
  preventDefault(): void;
  stopImmediatePropagation(): void;
};

export type DomDocument = {
  addEventListener(type: "click", listener: (event: DomClickEvent) => void, capture: true): void;
  removeEventListener(type: "click", listener: (event: DomClickEvent) => void, capture: true): void;
};
