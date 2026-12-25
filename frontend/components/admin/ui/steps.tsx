"use client";

import { type ReactNode, useId } from "react";
import { clsx } from "clsx";

import { useI18n } from "@/lib/i18n/client";

/** An open circle that becomes a green check. The check is drawn when the step is done. */
export function StepMark({ done, className }: { done: boolean; className?: string }) {
  const { t } = useI18n();
  return (
    <span
      className={clsx(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-[50%] border-2 transition-colors duration-(--t-ui)",
        done ? "border-ok bg-ok" : "border-control bg-sheet",
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 text-sheet" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
        <path pathLength="1" className="draw draw-slow" data-drawn={done || undefined} d="M3.5 8.5l3 3 6-7" />
      </svg>
      {done ? <span className="sr-only">{t("admin.steps.done")}</span> : null}
    </span>
  );
}

/** The groups of a longer form, one below the other. All of them can be filled in any order. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol>{children}</ol>;
}

type StepProps = {
  title: string;
  description?: ReactNode;
  /** What the step needs is there. */
  done: boolean;
  /** h2 when no other heading stands between the title of the page and the steps. */
  heading?: "h2" | "h3";
  children: ReactNode;
};

export function Step({ title, description, done, heading: Heading = "h3", children }: StepProps) {
  const id = useId();
  return (
    <li className="step relative grid gap-x-10 gap-y-5 pb-12 pl-11 last:pb-2 xl:grid-cols-[13rem_minmax(0,1fr)] xl:pl-12">
      <StepMark done={done} className="absolute top-0 left-0" />
      <span aria-hidden="true" className="step-line absolute top-9 bottom-2 left-[0.8125rem] w-0.5 bg-rule">
        <span className={clsx("block h-full origin-top bg-ok transition-transform duration-(--t-move)", done ? "scale-y-100" : "scale-y-0")} />
      </span>
      <div className="space-y-1">
        <Heading id={id} className="q-4 pt-0.5">
          {title}
        </Heading>
        {description ? <p className="text-small text-ink-2">{description}</p> : null}
      </div>
      <div role="group" aria-labelledby={id} className="min-w-0">
        {children}
      </div>
    </li>
  );
}
