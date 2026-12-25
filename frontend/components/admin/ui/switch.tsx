"use client";

import { forwardRef } from "react";
import { clsx } from "clsx";

import { useFieldControl } from "./field";

export type SwitchProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { className, disabled, ...props },
  ref,
) {
  const { id, "aria-describedby": describedBy } = useFieldControl(props);
  return (
    // The label makes the whole track clickable; the name comes from Field or aria-label.
    <label
      className={clsx(
        "group inline-flex min-h-11 items-center md:min-h-0",
        disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer",
        className,
      )}
    >
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        className="peer sr-only"
        disabled={disabled}
        {...props}
        id={id}
        aria-describedby={describedBy}
      />
      <span
        aria-hidden="true"
        className="inline-flex h-6 w-10 items-center rounded-[12px] border border-control bg-sheet outline-2 outline-offset-2 outline-transparent transition-colors peer-checked:border-ink peer-checked:bg-ink peer-focus-visible:outline-ink"
      >
        <span className="ml-[3px] block h-4 w-4 rounded-[50%] bg-control transition-[transform,background-color] duration-(--t-state) ease-spring group-has-[:checked]:translate-x-4 group-has-[:checked]:bg-sheet motion-reduce:duration-0" />
      </span>
    </label>
  );
});
