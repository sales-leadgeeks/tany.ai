/** Duration of a motion token in milliseconds. globals.css is the only place with values. */
export function duration(token: "--t-move" | "--t-ui"): number {
  if (typeof document === "undefined" || typeof Element.prototype.animate !== "function") return 0;
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value.endsWith("ms") ? Number.parseFloat(value) : Number.parseFloat(value) * 1000 || 0;
}

export function easing(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--e").trim() || "ease-out";
}

export type Origin = { rect: DOMRect; fontSize: number };

/** Where a text is on the screen, for a later `travel`. */
export function originOf(element: Element): Origin {
  return { rect: element.getBoundingClientRect(), fontSize: Number.parseFloat(getComputedStyle(element).fontSize) };
}

/**
 * Moves a text from where it was to where it is now. A copy above the page does it,
 * because the text itself is inside a scrolling column that would cut it off. The
 * returned function ends it at once.
 */
export function travel(target: HTMLElement, from: Origin, onEnd?: () => void): () => void {
  const time = duration("--t-move");
  if (!time) {
    onEnd?.();
    return () => {};
  }
  const to = target.getBoundingClientRect();
  const scale = from.fontSize / Number.parseFloat(getComputedStyle(target).fontSize);
  const copy = target.cloneNode(true) as HTMLElement;
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    position: "fixed",
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    // The surface of the text sets its colour, and the copy is not on it.
    color: getComputedStyle(target).color,
    margin: "0",
    zIndex: "60",
    pointerEvents: "none",
    transformOrigin: "0 0",
  });
  document.body.append(copy);
  const options = { duration: time, easing: easing() };
  const hidden = target.animate({ opacity: [0, 0] }, time);
  const moving = copy.animate(
    { transform: [`translate(${from.rect.left - to.left}px, ${from.rect.top - to.top}px) scale(${scale})`, "none"] },
    options,
  );
  const end = () => {
    if (!copy.isConnected) return;
    copy.remove();
    hidden.cancel();
    onEnd?.();
  };
  moving.onfinish = end;
  return () => {
    moving.cancel();
    end();
  };
}

/** Finishes a running page transition at once. React would let the next page wait for it. */
export function endPageTransition(): void {
  // Too new for the types of TypeScript, and not in every browser.
  (document as { activeViewTransition?: { skipTransition(): void } | null }).activeViewTransition?.skipTransition();
}
