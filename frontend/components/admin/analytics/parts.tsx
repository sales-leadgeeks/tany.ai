"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { clsx } from "clsx";

import { useI18n } from "@/lib/i18n/client";

export const NO_DATA = "–";

// The chart library is large and only this page needs it.
export const TimeSeriesChart = dynamic(() => import("./TimeSeriesChart"), {
  ssr: false,
  loading: () => <div className="h-full bg-shade" />,
});

/** Numbers that belong together. */
export function Figures({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 items-end gap-6 xl:grid-cols-4">{children}</dl>;
}

type FigureProps = { label: string; value: string; detail?: string; /** One of the numbers the page is opened for. */ lead?: boolean };

export function Figure({ label, value, detail, lead = false }: FigureProps) {
  return (
    <div className="self-start">
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className={clsx("mt-1", lead ? "q-2" : "q-4")}>{value}</dd>
      {detail ? <dd className="mt-1 text-fine text-ink-2">{detail}</dd> : null}
    </div>
  );
}

type ChartFrameProps = { title: string; empty: boolean; actions?: ReactNode; /** Inside a section it is 3. */ level?: 2 | 3; children: ReactNode };

export function ChartFrame({ title, empty, actions, level = 2, children }: ChartFrameProps) {
  const { t } = useI18n();
  const Title = `h${level}` as const;
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex min-h-8 items-baseline justify-between gap-4">
        <Title className="font-semibold">{title}</Title>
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

export const CELL = "py-2.5 pr-6 last:pr-0 align-top whitespace-nowrap";
const HEAD = "py-2 pr-6 last:pr-0 whitespace-nowrap text-fine font-normal text-ink-2";
/** Columns of numbers end at the same edge, so that they can be compared. */
export const NUMBER = "text-right";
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

/** A column that a phone has no room for. What it says is somewhere else in the row. */
export const WIDE = "max-md:hidden";

type Title = string | { title: string; className: string };
const titleOf = (column: Title) => (typeof column === "string" ? column : column.title);

/** Column titles: texts to the left, numbers to the right. */
export function Head({ texts = [], numbers = [] }: { texts?: Title[]; numbers?: Title[] }) {
  return (
    <thead>
      <tr>
        {[...texts, ...numbers].map((column, index) => (
          <th
            key={titleOf(column)}
            scope="col"
            className={clsx(HEAD, index < texts.length ? "text-left" : NUMBER, typeof column !== "string" && column.className)}
          >
            {titleOf(column)}
          </th>
        ))}
      </tr>
    </thead>
  );
}
