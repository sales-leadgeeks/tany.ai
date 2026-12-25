import type { ReactNode } from "react";
import { clsx } from "clsx";

type EmptyStateProps = {
  title: string;
  /** Why nothing is here, or what will be. */
  children: ReactNode;
  /** The one thing to do about it. */
  action: ReactNode;
  /** A picture, for the emptiness that a new owner sees most. */
  art?: ReactNode;
};

/** Says what is missing here, why, and what to do about it. */
export function EmptyState({ title, children, action, art }: EmptyStateProps) {
  return (
    <div className={clsx("border-t border-rule py-10", art && "flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-10")}>
      {art}
      <div className="space-y-2">
        <p className="q-4">{title}</p>
        <div className="max-w-[34rem] text-small text-ink-2">{children}</div>
        <div className="pt-3">{action}</div>
      </div>
    </div>
  );
}
