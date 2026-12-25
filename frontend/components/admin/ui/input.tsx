"use client";

import { forwardRef } from "react";
import { clsx } from "clsx";

import { useFieldControl } from "./field";

/** Classes shared by text inputs, textareas and selects. */
export function controlClass(invalid: boolean, className?: string, well = false): string {
  if (well) {
    return clsx(
      // Pressed in, with an edge that has the contrast of a control.
      "ls-well min-h-12 w-full rounded-[14px] px-3.5 py-2.5 text-text text-ink outline-offset-0 transition-[outline-color] placeholder:text-ink-2",
      "border disabled:cursor-not-allowed disabled:opacity-45",
      invalid ? "border-danger outline-danger" : "border-control hover:border-ink",
      className,
    );
  }
  return clsx(
    // 16px on phones, or iOS zooms into the field.
    "min-h-11 w-full rounded-control border bg-sheet px-3 py-2 text-text text-ink transition-[border-color] md:min-h-10 md:text-small",
    "-outline-offset-1 placeholder:text-ink-2 hover:border-ink disabled:cursor-not-allowed disabled:opacity-45",
    invalid ? "border-danger outline-danger" : "border-control",
    className,
  );
}

export type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
  /** The look of the public page. */
  well?: boolean;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid: invalidProp, well, type = "text", ...props },
  ref,
) {
  const { invalid, ...field } = useFieldControl({ ...props, invalid: invalidProp });
  return <input ref={ref} type={type} {...props} {...field} className={controlClass(invalid, className, well)} />;
});
