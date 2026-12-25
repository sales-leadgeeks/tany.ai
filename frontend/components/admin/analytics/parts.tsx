"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";

import { useI18n } from "@/lib/i18n/client";

export const NO_DATA = "–";

// The chart library is large and only this page needs it.
export const TimeSeriesChart = dynamic(() => import("./TimeSeriesChart"), {
  ssr: false,
  loading: () => <div className="h-full bg-shade" />,
});

/** Numbers that belong together, in one line between two rules. */
export function Figures({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-x-6 gap-y-6 border-t border-ink pt-5 xl:grid-cols-4">{children}</dl>;
}

export function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div>
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className="q-3 mt-1">{value}</dd>
      {detail ? <dd className="mt-1 text-fine text-ink-2">{detail}</dd> : null}
    </div>
  );
}

export function ChartFrame({ title, empty, actions, children }: { title: string; empty: boolean; actions?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex min-h-8 items-baseline justify-between gap-4">
        <h3 className="font-semibold">{title}</h3>
        {actions}
      </div>
      {empty ? (
        <p className="border-t border-rule py-4 text-small text-ink-2">{t("insights.analytics.noData")}</p>
      ) : (
        <div className="h-52 w-full min-w-0">{children}</div>
      )}
    </section>
  );
}

export const CELL = "py-2.5 pr-6 align-top whitespace-nowrap";
export const HEAD = "py-2 pr-6 text-left whitespace-nowrap text-fine font-normal text-ink-2";
export const ROW = "border-t border-rule";

export function TableFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Focusable so keyboard users can scroll it sideways on narrow screens.
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto -outline-offset-2">
      <table className="min-w-full text-small">{children}</table>
    </div>
  );
}

/** The numbers behind a chart, for anyone who cannot read them off it. */
export function Numbers({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4 md:min-h-8">{summary}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** The page that has more about a group of numbers. */
export function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4 md:min-h-0">
      {children}
    </Link>
  );
}
