import type { ReactNode } from "react";

/** Says what will appear here and, where possible, how to make it appear. */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="space-y-2 border-t border-rule py-8">
      <p className="q-4">{title}</p>
      {children ? <div className="max-w-[34rem] text-small text-ink-2">{children}</div> : null}
    </div>
  );
}
