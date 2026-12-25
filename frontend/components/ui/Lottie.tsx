"use client";

import { useEffect, useRef } from "react";
import { clsx } from "clsx";

type Source = () => Promise<{ default: object }>;

// The player only draws SVG and weighs 47 kB, so it is fetched when a picture is shown.
const loadPlayer = () => import("lottie-web/build/player/lottie_light");

/** Fetches a picture ahead of time, for a moment that must not start late. */
export function prepareLottie(source: Source): void {
  void Promise.all([loadPlayer(), source()]).catch(() => {});
}

type LottieProps = {
  /** A function outside of the component: `() => import("@/assets/lottie/name.json")`. */
  source: Source;
  className?: string;
};

/**
 * Plays a picture of assets/lottie once and leaves its last frame, which is a complete
 * still. With reduced motion there is only that. The size is reserved, so nothing jumps,
 * and if the files cannot be loaded the space stays empty: it is only a picture.
 */
export function Lottie({ source, className }: LottieProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    let stop = () => {};
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    Promise.all([loadPlayer(), source()]).then(
      ([{ default: player }, { default: data }]) => {
        const container = ref.current;
        if (gone || !container) return;
        const animation = player.loadAnimation({
          container,
          renderer: "svg",
          loop: false,
          autoplay: !still,
          // The player writes into the data that it gets.
          animationData: structuredClone(data),
        });
        if (still) animation.addEventListener("DOMLoaded", () => animation.goToAndStop(animation.totalFrames - 1, true));
        stop = () => animation.destroy();
      },
      () => {},
    );
    return () => {
      gone = true;
      stop();
    };
  }, [source]);

  return <div ref={ref} aria-hidden="true" className={clsx("aspect-4/3 w-60 max-w-full shrink-0", className)} />;
}
