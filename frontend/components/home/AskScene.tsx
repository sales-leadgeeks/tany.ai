"use client";

import { useEffect } from "react";

import type { ExampleLine } from "./ask-scene";

const SEEN_KEY = "tany_scene";

/** The scene is for a first visit. When the browser keeps no notes, it is left out. */
export function isSceneDue(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === null && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Plays the opening scene once per session. Its code comes after the page, and only then. */
export function AskScene({ lines }: { lines: ExampleLine[] }) {
  useEffect(() => {
    if (!isSceneDue()) return;
    const controller = new AbortController();
    void import("./ask-scene").then(
      ({ playAskScene }) => {
        if (controller.signal.aborted) return;
        void playAskScene(lines, controller.signal, () => sessionStorage.setItem(SEEN_KEY, "1"));
      },
      () => {}, // Offline: the page is complete without it.
    );
    return () => controller.abort();
  }, [lines]);
  return null;
}
