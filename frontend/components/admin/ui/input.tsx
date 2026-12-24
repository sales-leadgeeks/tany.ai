"use client";

import { forwardRef } from "react";
import { clsx } from "clsx";

import { useFieldControl } from "./field";

/** Classes shared by text inputs, textareas and selects. */
export function controlClass(invalid: boolean, className?: string): string {
  return clsx(
    "w-full rounded-md border bg-card px-3 py-2 text-sm text-foreground shadow-sm transition-colors duration-200",
    "placeholder:text-muted-foreground focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60",
    invalid ? "border-destructive focus:ring-destructive/40" : "border-input focus:border-ring focus:ring-ring/40",
    className,
  );
}

export type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid: invalidProp, type = "text", ...props },
  ref,
) {
  const { invalid, ...field } = useFieldControl({ ...props, invalid: invalidProp });
  return <input ref={ref} type={type} {...props} {...field} className={controlClass(invalid, className)} />;
});
