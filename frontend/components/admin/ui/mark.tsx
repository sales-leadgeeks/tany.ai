import type { ReactNode } from "react";
import { clsx } from "clsx";

import type { LineKind } from "@/lib/marks";

/** A name in the colour of its kind. */
export function Mark({ kind, className, children }: { kind: LineKind; className?: string; children: ReactNode }) {
  return (
    <span data-kind={kind} className={clsx("mark", className)}>
      {children}
    </span>
  );
}
