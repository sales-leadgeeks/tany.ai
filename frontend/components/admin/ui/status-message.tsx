import type { ReactNode } from "react";
import { clsx } from "clsx";

export type StatusTone = "success" | "error" | "info" | "warning";
export type Status = { type: StatusTone; message: string } | null;

/** Text and background pairs that meet WCAG AA in both themes. */
export const STATUS_TONES: Record<StatusTone, string> = {
  success: "border-emerald-600/50 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  error: "border-red-600/50 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200",
  warning: "border-amber-600/50 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  info: "border-border bg-muted text-foreground",
};

type StatusMessageProps = { status: Status; className?: string; children?: ReactNode };

/**
 * Inline result of the last action. The live region stays mounted while empty,
 * because screen readers only announce changes inside a region they already know.
 * empty:mb-0 keeps the empty region from adding a gap to a space-y stack.
 */
export function StatusMessage({ status, className, children }: StatusMessageProps) {
  return (
    <div role="status" aria-live="polite" className={clsx("empty:mb-0", className)}>
      {status ? (
        <div className={clsx("rounded-md border px-3 py-2 text-sm", STATUS_TONES[status.type])}>
          {status.message}
          {children}
        </div>
      ) : null}
    </div>
  );
}
