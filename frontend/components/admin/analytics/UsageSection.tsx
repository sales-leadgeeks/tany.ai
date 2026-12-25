"use client";

import { useMemo } from "react";
import { clsx } from "clsx";

import { providerLabel } from "@/lib/ai";
import type { I18n } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import type { AIUsageSummary, AIUsageTotals } from "@/lib/types/admin";

import { Section } from "../ui/section";
import { CELL, ChartFrame, Figure, Figures, Head, More, NO_DATA, NUMBER, Numbers, ROW, TableFrame, TimeSeriesChart, WIDE } from "./parts";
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
  const input = totals.promptTokens;
  const output = totals.completionTokens + totals.thoughtTokens;

  return (
    <Section
      title={t("insights.usage.title")}
      description={t("insights.usage.description")}
      actions={canChangeModel ? <More href="/admin/ai">{t("insights.usage.change")}</More> : null}
    >
      <div className="space-y-10">
        <Figures>
          <Figure
            lead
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
        </Figures>

        <div>
          <ChartFrame level={3} title={t("insights.usage.perDay")} empty={!points.some((point) => point.total > 0)}>
            <TimeSeriesChart data={points} dataKey="total" name={t("insights.usage.total")} kind="bar" formatValue={format.usd} />
          </ChartFrame>
          <DailyCosts points={points} providers={providers} />
        </div>

        <div className="space-y-3">
          <h3 className="font-semibold">{t("insights.usage.perModel")}</h3>
        {models.length === 0 ? (
          <p className="text-ink-2">{t("insights.usage.none")}</p>
        ) : (
          <TableFrame label={t("insights.usage.perModelTable")}>
            <Head texts={[t("insights.usage.model"), { title: t("insights.usage.task"), className: WIDE }]} numbers={[t("insights.usage.cost"), t("insights.usage.calls"), t("insights.usage.failed"), t("insights.usage.input"), t("insights.usage.output")]} />
            <tbody>
              {models.map((row) => (
                <tr className={ROW} key={`${row.provider}/${row.model}/${row.task}`}>
                  <th scope="row" className={`${CELL} text-left font-semibold`}>
                    {row.model}
                    <span className="block text-fine font-normal text-ink-2">
                      {providerLabel(t, row.provider)}
                      <span className="md:hidden">, {t(`insights.usage.tasks.${row.task}`)}</span>
                    </span>
                  </th>
                  <td className={clsx(CELL, WIDE)}>{t(`insights.usage.tasks.${row.task}`)}</td>
                  <td className={clsx(CELL, NUMBER)}>{formatCost(i18n, row)}</td>
                  <td className={clsx(CELL, NUMBER)}>{format.number(row.calls)}</td>
                  <td className={clsx(CELL, NUMBER)}>{format.number(row.failed)}</td>
                  <td className={clsx(CELL, NUMBER)}>{format.number(row.promptTokens)}</td>
                  <td className={clsx(CELL, NUMBER)}>{format.number(row.completionTokens + row.thoughtTokens)}</td>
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
          <Head
            texts={[t("insights.usage.date")]}
            numbers={[t("insights.usage.total"), ...providers.map((provider) => providerLabel(t, provider)), t("insights.usage.calls")]}
          />
          <tbody>
            {points.map((point) => (
              <tr key={point.date} className={ROW}>
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  {format.day(point.date)}
                </th>
                <td className={clsx(CELL, NUMBER)}>{point.total > 0 ? format.usd(point.total) : NO_DATA}</td>
                {providers.map((provider) => (
                  <td key={provider} className={clsx(CELL, NUMBER)}>
                    {point.costs[provider] > 0 ? format.usd(point.costs[provider]) : NO_DATA}
                  </td>
                ))}
                <td className={clsx(CELL, NUMBER)}>{format.number(point.calls)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
    </Numbers>
  );
}
