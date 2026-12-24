"use client";

import { useMemo } from "react";

import { providerColor, providerLabel } from "@/lib/ai";
import type { I18n } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import type { AIUsageSummary, AIUsageTotals } from "@/lib/types/admin";

import { ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { CELL, ChartCard, HEAD, Metric, NO_DATA, TableFrame, TimeSeriesChart } from "./parts";
import { buildCostSeries, type CostPoint } from "./utils";

function formatCost({ t, format }: I18n, { costUsd, unpriced, calls }: AIUsageTotals): string {
  if (unpriced === calls && calls > 0) return t("insights.usage.unknown");
  return unpriced > 0 ? `≥ ${format.usd(costUsd)}` : format.usd(costUsd);
}

/** What the AI providers were used for and what it probably cost. */
type UsageSectionProps = { usage: AIUsageSummary; from: string; to: string; canChangeModel: boolean };

export function UsageSection({ usage, from, to, canChangeModel }: UsageSectionProps) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const { totals, models } = usage;
  const { providers, points } = useMemo(() => buildCostSeries(usage, from, to), [usage, from, to]);
  // Free providers would only add an empty entry to the legend.
  const charged = providers.filter((provider) => points.some((point) => point.costs[provider] > 0));
  const input = totals.promptTokens;
  const output = totals.completionTokens + totals.thoughtTokens;

  return (
    <section aria-labelledby="ai-usage" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="ai-usage" className="text-lg font-semibold text-foreground">
            {t("insights.usage.title")}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("insights.usage.description")}
          </p>
        </div>
        {canChangeModel ? (
          <ButtonLink href="/admin/ai" variant="secondary" size="sm">
            {t("insights.usage.change")}
          </ButtonLink>
        ) : null}
      </div>

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label={t("insights.usage.cost")}
          value={formatCost(i18n, totals)}
          detail={totals.unpriced > 0 ? t("insights.usage.unpriced", { count: totals.unpriced }) : undefined}
        />
        <Metric
          label={t("insights.usage.calls")}
          value={format.number(totals.calls)}
          detail={totals.calls > 0 ? t("insights.usage.failedShare", { count: format.number(totals.failed), share: format.percent(totals.failed / totals.calls) }) : undefined}
        />
        <Metric
          label={t("insights.usage.input")}
          value={format.number(input)}
          detail={input > 0 ? t("insights.usage.cached", { share: format.percent(totals.cachedTokens / input) }) : undefined}
        />
        <Metric
          label={t("insights.usage.output")}
          value={format.number(output)}
          detail={output > 0 ? t("insights.usage.reasoning", { share: format.percent(totals.thoughtTokens / output) }) : undefined}
        />
      </dl>

      <ChartCard title={t("insights.usage.perDay")} empty={charged.length === 0}>
        <TimeSeriesChart
          data={points}
          series={charged.map((provider) => ({
            dataKey: `costs.${provider}`,
            name: providerLabel(t, provider),
            color: providerColor(provider),
          }))}
          kind="bar"
          formatValue={format.usd}
        />
      </ChartCard>
      <DailyCosts points={points} providers={providers} />

      <Card title={t("insights.usage.perModel")}>
        {models.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("insights.usage.none")}</p>
        ) : (
          <TableFrame label={t("insights.usage.perModelTable")}>
            <thead>
              <tr>
                {[t("insights.usage.model"), t("insights.usage.task"), t("insights.usage.calls"), t("insights.usage.failed"), t("insights.usage.input"), t("insights.usage.output"), t("insights.usage.cost")].map((header) => (
                  <th key={header} scope="col" className={HEAD}>
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {models.map((row) => (
                <tr key={`${row.provider}/${row.model}/${row.task}`}>
                  <th scope="row" className={`${CELL} text-left font-medium`}>
                    {row.model}
                    <span className="block text-xs font-normal text-muted-foreground">{providerLabel(t, row.provider)}</span>
                  </th>
                  <td className={CELL}>{t(`insights.usage.tasks.${row.task}`)}</td>
                  <td className={CELL}>{format.number(row.calls)}</td>
                  <td className={CELL}>{format.number(row.failed)}</td>
                  <td className={CELL}>{format.number(row.promptTokens)}</td>
                  <td className={CELL}>{format.number(row.completionTokens + row.thoughtTokens)}</td>
                  <td className={`${CELL} whitespace-nowrap`}>{formatCost(i18n, row)}</td>
                </tr>
              ))}
            </tbody>
          </TableFrame>
        )}
      </Card>
    </section>
  );
}

/** The numbers behind the chart. */
function DailyCosts({ points, providers }: { points: CostPoint[]; providers: string[] }) {
  const { t, format } = useI18n();
  if (providers.length === 0) return null;
  return (
    <details className="rounded-2xl border border-border bg-card px-4 py-3 shadow-sm sm:px-6">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">{t("insights.usage.showDaily")}</summary>
      <div className="mt-3">
        <TableFrame label={t("insights.usage.daily")}>
          <thead>
            <tr>
              {[t("insights.usage.date"), t("insights.usage.calls"), ...providers.map((provider) => providerLabel(t, provider)), t("insights.usage.total")].map((header) => (
                <th key={header} scope="col" className={HEAD}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {points.map((point) => (
              <tr key={point.date}>
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  {format.day(point.date)}
                </th>
                <td className={CELL}>{format.number(point.calls)}</td>
                {providers.map((provider) => (
                  <td key={provider} className={CELL}>
                    {point.costs[provider] > 0 ? format.usd(point.costs[provider]) : NO_DATA}
                  </td>
                ))}
                <td className={CELL}>{point.total > 0 ? format.usd(point.total) : NO_DATA}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </div>
    </details>
  );
}
