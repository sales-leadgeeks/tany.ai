"use client";

import { ViewTransition } from "react";
import { clsx } from "clsx";

import { useI18n } from "@/lib/i18n/client";

/** Where a line of text will be. It stands still: the content fades in over it. */
function Line({ className }: { className?: string }) {
  return <div className={clsx("bg-shade", className)} />;
}

function Loading({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <ViewTransition exit="leave" default="none">
      <div role="status">
        <span className="sr-only">{t("common.loading")}</span>
        {children}
      </div>
    </ViewTransition>
  );
}

const WIDTHS = ["w-56", "w-72", "w-44", "w-64", "w-52", "w-60"];

/** Placeholder for list pages: a toolbar and lines. */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Loading>
      <div className="flex justify-between gap-3 pb-6">
        <Line className="h-10 w-64" />
        <Line className="h-10 w-36" />
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-6 border-t border-rule py-4">
          <div className="space-y-2">
            <Line className={clsx("h-4", WIDTHS[index % WIDTHS.length])} />
            <Line className="h-3 w-40" />
          </div>
          <Line className="hidden h-4 w-32 sm:block" />
        </div>
      ))}
    </Loading>
  );
}

/** Placeholder for form pages: titles to the left, fields to the right. */
export function FormSkeleton({ groups = 2 }: { groups?: number }) {
  return (
    <Loading>
      <div className="space-y-12">
        {Array.from({ length: groups }, (_, group) => (
          <div key={group} className="grid gap-x-10 gap-y-5 border-t border-rule pt-5 xl:grid-cols-[15rem_minmax(0,1fr)]">
            <Line className="h-5 w-32" />
            <div className="max-w-[34rem] space-y-5">
              {[0, 1, 2].map((field) => (
                <div key={field} className="space-y-2">
                  <Line className="h-3 w-24" />
                  <Line className="h-10 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** Placeholder for pages of figures: a line of numbers and a chart. */
export function FiguresSkeleton() {
  return (
    <Loading>
      <div className="grid grid-cols-2 gap-6 border-t border-rule py-6 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="space-y-2">
            <Line className="h-3 w-24" />
            <Line className="h-7 w-20" />
          </div>
        ))}
      </div>
      <Line className="h-64" />
    </Loading>
  );
}
