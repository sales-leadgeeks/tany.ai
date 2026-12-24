"use client";

import { forwardRef } from "react";

import { useFieldControl } from "./field";
import { controlClass } from "./input";

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, invalid: invalidProp, ...props },
  ref,
) {
  const { invalid, ...field } = useFieldControl({ ...props, invalid: invalidProp });
  return <select ref={ref} {...props} {...field} className={controlClass(invalid, className)} />;
});
