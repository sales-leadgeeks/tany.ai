"use client";

import { useMemo } from "react";

import { providerColor, providerLabel } from "@/lib/ai";
import type { I18n } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import type { AIUsageSummary, AIUsageTotals } from "@/lib/types/admin";

import { Section } from "../ui/section";
import { CELL, ChartFrame, Figure, HEAD, More, NO_DATA, Numbers, ROW, TableFrame, TimeSeriesChart } from "./parts";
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
    <Section
      title={t("insights.usage.title")}
      description={t("insights.usage.description")}
      actions={canChangeModel ? <More href="/admin/ai">{t("insights.usage.change")}</More> : null}
    >
      <div className="space-y-10">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 xl:grid-cols-4">
          <Figure
            label={t("insights.usage.cost")}
            value={formatCost(i18n, totals)}
            detail={totals.unpriced > 0 ? t("insights.usage.unpriced", { count: totals.unpriced }) : undefined}
          />
          <Figure
            label={t("insights.usage.calls")}
            value={format.number(totals.calls)}
            detail={totals.calls > 0 ? t("insights.usage.failedShare", { count: format.number(totals.failed), share: format.percent(totals.failed / totals.calls) }) : undefined}
          />
          <Figure
            label={t("insights.usage.input")}
            value={format.number(input)}
            detail={input > 0 ? t("insights.usage.cached", { share: format.percent(totals.cachedTokens / input) }) : undefined}
          />
          <Figure
            label={t("insights.usage.output")}
            value={format.number(output)}
            detail={output > 0 ? t("insights.usage.reasoning", { share: format.percent(totals.thoughtTokens / output) }) : undefined}
          />
        </dl>

        <div>
          <ChartFrame title={t("insights.usage.perDay")} empty={charged.length === 0}>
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
          </ChartFrame>
          <DailyCosts points={points} providers={providers} />
        </div>

        <div className="space-y-3">
          <h3 className="font-semibold">{t("insights.usage.perModel")}</h3>
        {models.length === 0 ? (
          <p className="text-ink-2">{t("insights.usage.none")}</p>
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
            <tbody>
              {models.map((row) => (
                <tr className={ROW} key={`${row.provider}/${row.model}/${row.task}`}>
                  <th scope="row" className={`${CELL} text-left font-semibold`}>
                    {row.model}
                    <span className="block text-fine font-normal text-ink-2">{providerLabel(t, row.provider)}</span>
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
        </div>
      </div>
    </Section>
  );
}

/** The numbers behind the chart. */
function DailyCosts({ points, providers }: { points: CostPoint[]; providers: string[] }) {
  const { t, format } = useI18n();
  if (providers.length === 0) return null;
  return (
    <Numbers summary={t("insights.usage.showDaily")}>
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
          <tbody>
            {points.map((point) => (
              <tr key={point.date} className={ROW}>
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
    </Numbers>
  );
}
