"use client";

import { useEffect, useRef } from "react";

/**
 * Decoration for mouse users: a glow that follows the pointer, and the pointer's
 * position inside any `[data-pointer-effect]` element as --px and --py (-1 to 1),
 * which globals.css turns into a tilt or a pull. One listener serves the page.
 */
export function PointerEffects() {
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const allowed = window.matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    let current: HTMLElement | null = null;

    const release = () => {
      current?.style.removeProperty("--px");
      current?.style.removeProperty("--py");
      current = null;
    };
    const handleMove = (event: PointerEvent) => {
      if (!allowed.matches) return;
      if (glowRef.current) {
        glowRef.current.style.translate = `${event.clientX}px ${event.clientY}px`;
        glowRef.current.style.opacity = "1";
      }
      const target = (event.target as Element).closest<HTMLElement>("[data-pointer-effect]");
      if (target !== current) release();
      if (!target) return;
      current = target;
      const { left, top, width, height } = target.getBoundingClientRect();
      target.style.setProperty("--px", (((event.clientX - left) / width) * 2 - 1).toFixed(3));
      target.style.setProperty("--py", (((event.clientY - top) / height) * 2 - 1).toFixed(3));
    };
    const handleLeave = () => {
      release();
      if (glowRef.current) glowRef.current.style.opacity = "0";
    };

    document.addEventListener("pointermove", handleMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", handleLeave);
    return () => {
      document.removeEventListener("pointermove", handleMove);
      document.documentElement.removeEventListener("pointerleave", handleLeave);
    };
  }, []);

  return <div ref={glowRef} aria-hidden="true" className="pointer-glow" />;
}
