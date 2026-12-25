"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

import { duration, easing } from "./motion";

/**
 * Lets the lines of a list glide to their new place when the order changes, and new ones
 * fade in. Put the returned ref on the list and `data-line={id}` on its lines. Only
 * transform and opacity change, and a second change continues from where the first is.
 */
export function useListMotion<T extends HTMLElement>(ids: string[]) {
  const listRef = useRef<T>(null);
  const places = useRef<Map<string, number> | null>(null);
  const skipped = useRef(false);
  const order = ids.join("\n");

  useLayoutEffect(() => {
    const lines = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-line]") ?? [])];
    const before = places.current;
    const after = new Map(lines.map((line) => [line.dataset.line ?? "", line.offsetTop]));
    places.current = after;
    const time = duration("--t-move");
    // Nothing moves when the page opens, or after a drag that has already moved it.
    if (!before || skipped.current || !time) {
      skipped.current = false;
      return;
    }
    for (const line of lines) {
      const id = line.dataset.line ?? "";
      const old = before.get(id);
      if (old === undefined) {
        line.animate({ opacity: [0, 1] }, { duration: duration("--t-state"), easing: easing("--e-out") });
        continue;
      }
      // A line that is still on its way starts from where it is now.
      const running = new DOMMatrixReadOnly(getComputedStyle(line).transform).m42;
      const distance = old - (after.get(id) ?? old) + running;
      line.getAnimations().forEach((animation) => animation.id === "list-motion" && animation.cancel());
      if (Math.abs(distance) < 1) continue;
      line.animate(
        { transform: [`translateY(${distance}px)`, "none"] },
        { id: "list-motion", duration: time, easing: easing("--e-spring") },
      );
    }
  }, [order]);

  /** Call this when the next change has been shown already, for example by dragging. */
  const skipNext = useCallback(() => {
    skipped.current = true;
  }, []);

  return { listRef, skipNext };
}
