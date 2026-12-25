import { useId, type ReactNode } from "react";
import { clsx } from "clsx";

type SectionProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** "side" puts the title to the left of a form, where it explains a group of fields. */
  layout?: "stack" | "side";
  className?: string;
  children: ReactNode;
};

/** A titled group on the sheet. A rule and space separate groups; there are no boxes. */
export function Section({ title, description, actions, layout = "stack", className, children }: SectionProps) {
  const id = useId();
  const head =
    title || actions ? (
      <div className="flex flex-wrap content-start items-start justify-between gap-x-6 gap-y-3">
        <div className="max-w-[34rem] space-y-1">
          {title ? <h2 id={id} className="q-4">{title}</h2> : null}
          {description ? <p className="text-small text-ink-2">{description}</p> : null}
        </div>
        {actions}
      </div>
    ) : null;
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={clsx(
        "border-t border-ink pt-5",
        layout === "side" ? "grid gap-x-10 gap-y-5 xl:grid-cols-[15rem_minmax(0,1fr)]" : "space-y-5",
        className,
      )}
    >
      {head}
      <div className={clsx("min-w-0", layout === "side" && !head && "xl:col-start-2")}>{children}</div>
    </section>
  );
}
