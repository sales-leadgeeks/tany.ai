import type { ReactNode } from "react";
import { clsx } from "clsx";

import type { StatusTone } from "./status-message";

const TONES: Record<StatusTone, string> = {
  success: "font-semibold text-ok",
  error: "font-semibold text-danger",
  warning: "font-semibold text-ink",
  info: "text-ink-2",
};

/** A short fact about a line, such as a state. Words, not a pill. */
export function Badge({ tone = "info", children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={clsx("text-small", TONES[tone])}>{children}</span>;
}
