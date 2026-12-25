"use client";

import { forwardRef } from "react";

import { useFieldControl } from "./field";
import { controlClass } from "./input";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean; well?: boolean };

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid: invalidProp, well, ...props },
  ref,
) {
  const { invalid, ...field } = useFieldControl({ ...props, invalid: invalidProp });
  return (
    <textarea ref={ref} {...props} {...field} className={controlClass(invalid, `min-h-[120px] ${className ?? ""}`, well)} />
  );
});
