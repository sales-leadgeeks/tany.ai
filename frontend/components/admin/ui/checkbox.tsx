"use client";

import { useEffect, useRef } from "react";
import { clsx } from "clsx";

type CheckboxProps = {
  label: string;
  checked: boolean;
  /** Some, but not all, of what it stands for is ticked. */
  mixed?: boolean;
  onChange: () => void;
  className?: string;
};

/** The tick is drawn, so that it is seen to come and go. */
export function Checkbox({ label, checked, mixed = false, onChange, className }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <label className={clsx("inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center md:h-8 md:w-8", className)}>
      <input ref={ref} type="checkbox" aria-label={label} checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="check flex h-5 w-5 items-center justify-center rounded-control border border-control bg-sheet outline-2 outline-offset-2 outline-transparent transition-colors hover:border-ink peer-checked:border-ink peer-checked:bg-ink peer-indeterminate:border-ink peer-indeterminate:bg-ink peer-focus-visible:outline-ink"
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4 text-sheet" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
          <path pathLength="1" className="draw" data-drawn={checked || mixed || undefined} d={mixed && !checked ? "M4 8h8" : "M3.5 8.5l3 3 6-7"} />
        </svg>
      </span>
    </label>
  );
}
