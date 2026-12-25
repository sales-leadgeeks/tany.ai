import "@testing-library/jest-dom/vitest";

import { vi } from "vitest";

// Server code asks for the language of the request. Outside a request there is
// none, so tests get the default language unless they replace this mock.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

// Only a build of Next.js turns this into a font.
vi.mock("next/font/local", () => ({ default: () => ({ variable: "font-accent", className: "font-accent" }) }));

// jsdom knows the element but not how to open it. This does what the page relies on:
// the focus goes in, comes back, and closing is announced.
if (typeof HTMLDialogElement !== "undefined") {
  const before = new WeakMap<HTMLDialogElement, Element | null>();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    before.set(this, document.activeElement);
    this.open = true;
    this.querySelector<HTMLElement>("button, input")?.focus();
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    (before.get(this) as HTMLElement | null)?.focus();
    this.dispatchEvent(new Event("close"));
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
