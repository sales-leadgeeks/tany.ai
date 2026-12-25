import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";

/** The state of a line in a word. Only what needs attention stands out. */
export function Badge({ attention = false, children }: { attention?: boolean; children: ReactNode }) {
  if (!attention) return <span className="text-small text-ink-2">{children}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-small font-semibold">
      <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
      {children}
    </span>
  );
}
