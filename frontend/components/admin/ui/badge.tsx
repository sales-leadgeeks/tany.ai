import type { ReactNode } from "react";
import { clsx } from "clsx";

import { STATUS_TONES, type StatusTone } from "./status-message";

export function Badge({ tone = "info", children }: { tone?: StatusTone; children: ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        STATUS_TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
