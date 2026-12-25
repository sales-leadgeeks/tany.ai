import "@testing-library/jest-dom/vitest";

import { vi } from "vitest";

// Server code asks for the language of the request. Outside a request there is
// none, so tests get the default language unless they replace this mock.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

// jsdom knows the element but not how to open it. The page calls showModal and close.
if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
}

/** Everything is in view: jsdom has no layout. */
class VisibleObserver {
  constructor(private readonly report: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.report([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver = VisibleObserver as unknown as typeof IntersectionObserver;
