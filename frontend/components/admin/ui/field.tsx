"use client";

import { createContext, useContext, useId, type ReactNode } from "react";
import { clsx } from "clsx";

type FieldControl = { id: string; describedBy?: string; invalid: boolean };

const FieldContext = createContext<FieldControl | null>(null);

type FieldProps = {
  label: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  /** Puts the label next to the control, for switches. */
  inline?: boolean;
  className?: string;
  children: ReactNode;
};

/** Labels a control and connects its hint and error for assistive technology. */
export function Field({ label, error, hint, required = false, inline = false, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={clsx("space-y-1.5", className)}>
        <div className={clsx(inline ? "flex items-center gap-3" : "space-y-1.5")}>
          <label htmlFor={id} className="block text-sm font-medium text-foreground">
            {label}
            {required ? (
              <span aria-hidden="true" className="ml-0.5 text-destructive">
                *
              </span>
            ) : null}
          </label>
          {children}
        </div>
        {hint ? (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

/** Props that connect a control to the surrounding Field. Explicit props win. */
export function useFieldControl(props: { id?: string; "aria-describedby"?: string; invalid?: boolean }) {
  const field = useContext(FieldContext);
  const invalid = props.invalid ?? field?.invalid ?? false;
  return {
    id: props.id ?? field?.id,
    "aria-describedby": props["aria-describedby"] ?? field?.describedBy,
    "aria-invalid": invalid || undefined,
    invalid,
  };
}
