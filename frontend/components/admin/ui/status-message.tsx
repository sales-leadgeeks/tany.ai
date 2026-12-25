import type { ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { clsx } from "clsx";

export type StatusTone = "success" | "error" | "info" | "warning";
export type Status = { type: StatusTone; message: string } | null;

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
        <Notice tone={status.type}>
          {status.message}
          {children}
        </Notice>
      ) : null}
    </div>
  );
}

/** Success and errors are a line in their colour; anything longer gets a ground. */
export function Notice({ tone, className, children }: { tone: StatusTone; className?: string; children: ReactNode }) {
  const result = tone === "success" || tone === "error";
  const Icon = tone === "error" ? CircleAlert : CircleCheck;
  return (
    <div
      className={clsx(
        "flex items-start gap-2 text-small transition-opacity duration-(--t-state) starting:opacity-0",
        result ? "font-semibold" : "bg-shade px-4 py-3",
        { success: "text-ok", error: "text-danger", info: "text-ink", warning: "text-ink" }[tone],
        className,
      )}
    >
      {result ? <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> : null}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
