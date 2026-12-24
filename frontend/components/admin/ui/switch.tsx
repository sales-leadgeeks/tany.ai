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
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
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
        className="relative inline-flex h-6 w-10 items-center rounded-full border border-muted-foreground/50 bg-muted transition-colors duration-200 peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
      >
        <span className="ml-1 inline-block h-4 w-4 rounded-full bg-muted-foreground shadow-sm transition group-has-[:checked]:translate-x-4 group-has-[:checked]:bg-primary-foreground" />
      </span>
    </label>
  );
});
