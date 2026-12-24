import type { ReactNode } from "react";
import { clsx } from "clsx";

type CardProps = {
  title?: string;
  description?: ReactNode;
  /** Rendered on the right of the title. */
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function Card({ title, description, actions, className, children }: CardProps) {
  return (
    <section className={clsx("rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6", className)}>
      {title ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">{title}</h2>
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}
