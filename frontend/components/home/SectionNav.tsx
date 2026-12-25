"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clsx } from "clsx";

import { duration, easing } from "@/lib/motion";

export type SiteSection = { id: string; label: string };

/** Links to the sections. A lit tile lies under the one that is being read. */
export function SectionNav({ label, sections }: { label: string; sections: SiteSection[] }) {
  const [current, setCurrent] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const tileRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // The section that crosses a line a bit above the middle of the window.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) if (isIntersecting) setCurrent(target.id);
      },
      { rootMargin: "-42% 0px -57% 0px" },
    );
    for (const { id } of sections) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [sections]);

  useLayoutEffect(() => {
    const tile = tileRef.current;
    const place = (animated: boolean) => {
      const link = listRef.current?.querySelector<HTMLElement>("[aria-current]");
      if (!tile || !link) return;
      const from = tile.getBoundingClientRect();
      tile.hidden = link.offsetWidth === 0;
      Object.assign(tile.style, { left: `${link.offsetLeft}px`, width: `${link.offsetWidth}px` });
      const to = tile.getBoundingClientRect();
      const time = duration("--t-move");
      if (!animated || !time || !from.width || !to.width) return;
      tile.animate(
        { transform: [`translateX(${from.left - to.left}px) scaleX(${from.width / to.width})`, "none"] },
        { duration: time, easing: easing() },
      );
    };
    place(true);
    const resized = () => place(false);
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, [current]);

  return (
    <nav aria-label={label}>
      <ul ref={listRef} className="relative flex">
        <li aria-hidden="true" className="contents">
          <span ref={tileRef} hidden className="is-lit absolute inset-y-1 rounded-[99px]" />
        </li>
        {sections.map(({ id, label: text }) => (
          // From lg on the chat is always in view.
          <li key={id} className={clsx(id === "chat" && "hidden sm:block lg:hidden")}>
            <a
              href={`#${id}`}
              aria-current={id === current ? "location" : undefined}
              className="relative inline-flex min-h-11 items-center rounded-[99px] px-3 text-small font-semibold hover:underline hover:underline-offset-4 max-[23rem]:px-2 sm:px-4"
            >
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
