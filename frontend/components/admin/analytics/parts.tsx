"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";

import { useI18n } from "@/lib/i18n/client";

import { Card } from "../ui/card";

export const NO_DATA = "–";

// The chart library is large and only this page needs it.
export const TimeSeriesChart = dynamic(() => import("./TimeSeriesChart"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />,
});

export function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold text-foreground">{value}</dd>
      {detail ? <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd> : null}
    </div>
  );
}

export function ChartCard({ title, empty, actions, children }: { title: string; empty: boolean; actions?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <Card title={title} actions={actions}>
      <div className="h-52 w-full min-w-0">
        {empty ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            {t("insights.analytics.noData")}
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}

export const CELL = "px-3 py-2";
export const HEAD = `${CELL} text-left font-semibold text-muted-foreground`;

export function TableFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Focusable so keyboard users can scroll it sideways on narrow screens.
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <table className="min-w-full text-sm text-foreground">{children}</table>
    </div>
  );
}
