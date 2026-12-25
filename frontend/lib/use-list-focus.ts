"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

const CONTROLS = "a[href], button, input";

/**
 * Keeps the keyboard focus in a list whose lines move or disappear. The browser drops it
 * when the focused line is taken out of the document, even if it comes straight back.
 */
export function useListFocus(listRef: RefObject<HTMLElement | null>, ids: string[]) {
  const last = useRef<{ control: HTMLElement; line: number; position: number } | null>(null);
  const order = ids.join("\n");

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const remember = (event: FocusEvent) => {
      const control = event.target as HTMLElement;
      const line = control.closest<HTMLElement>("[data-line]");
      if (!line) return;
      last.current = {
        control,
        line: [...list.querySelectorAll("[data-line]")].indexOf(line),
        position: [...line.querySelectorAll(CONTROLS)].indexOf(control),
      };
    };
    // Focus that goes somewhere else on purpose has a target.
    const forget = (event: FocusEvent) => {
      if (event.relatedTarget && !list.contains(event.relatedTarget as Node)) last.current = null;
    };
    list.addEventListener("focusin", remember);
    list.addEventListener("focusout", forget);
    return () => {
      list.removeEventListener("focusin", remember);
      list.removeEventListener("focusout", forget);
    };
  }, [listRef]);

  useLayoutEffect(() => {
    if (!last.current || document.activeElement !== document.body) return;
    const { control, line, position } = last.current;
    if (control.isConnected) {
      control.focus({ preventScroll: true });
      return;
    }
    // The line is gone, so the same control of the next one takes over.
    const lines = listRef.current?.querySelectorAll<HTMLElement>("[data-line]") ?? [];
    const next = lines[Math.min(line, lines.length - 1)];
    next?.querySelectorAll<HTMLElement>(CONTROLS)[position]?.focus();
  }, [listRef, order]);
}
