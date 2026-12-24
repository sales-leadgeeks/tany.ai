"use client";

import { useMemo } from "react";

import { providerColor, providerLabel } from "@/lib/ai";
import { formatDay, formatNumber, formatPercent, formatUsd } from "@/lib/format";
import type { AIUsageSummary, AIUsageTotals } from "@/lib/types/admin";

import { ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { CELL, ChartCard, HEAD, Metric, NO_DATA, TableFrame, TimeSeriesChart } from "./parts";
import { buildCostSeries, type CostPoint } from "./utils";

const TASK_LABELS = { chat: "Chat", embedding: "Personalisasi", test: "Uji coba" };

function formatCost({ costUsd, unpriced, calls }: AIUsageTotals): string {
  if (unpriced === calls && calls > 0) return "Harga tidak diketahui";
  return unpriced > 0 ? `≥ ${formatUsd(costUsd)}` : formatUsd(costUsd);
}

/** What the AI providers were used for and what it probably cost. */
export function UsageSection({ usage, from, to }: { usage: AIUsageSummary; from: string; to: string }) {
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
            Token dan biaya AI
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Perkiraan dari harga resmi tiap model, tanpa diskon dan kuota gratis. Tagihan dari penyedia yang berlaku. Tetap dicatat
            walaupun analitik nonaktif.
          </p>
        </div>
        <ButtonLink href="/admin/ai" variant="secondary" size="sm">
          Ganti model
        </ButtonLink>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Perkiraan biaya"
          value={formatCost(totals)}
          detail={totals.unpriced > 0 ? `${formatNumber(totals.unpriced)} panggilan tanpa harga yang diketahui` : undefined}
        />
        <Metric
          label="Panggilan"
          value={formatNumber(totals.calls)}
          detail={totals.calls > 0 ? `${formatNumber(totals.failed)} gagal (${formatPercent(totals.failed / totals.calls)})` : undefined}
        />
        <Metric
          label="Token masuk"
          value={formatNumber(input)}
          detail={input > 0 ? `${formatPercent(totals.cachedTokens / input)} dari cache penyedia` : undefined}
        />
        <Metric
          label="Token keluar"
          value={formatNumber(output)}
          detail={output > 0 ? `${formatPercent(totals.thoughtTokens / output)} untuk bernalar` : undefined}
        />
      </dl>

      <ChartCard title="Perkiraan biaya per hari" empty={charged.length === 0}>
        <TimeSeriesChart
          data={points}
          series={charged.map((provider) => ({
            dataKey: `costs.${provider}`,
            name: providerLabel(provider),
            color: providerColor(provider),
          }))}
          kind="bar"
          formatValue={formatUsd}
        />
      </ChartCard>
      <DailyCosts points={points} providers={providers} />

      <Card title="Per model">
        {models.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada panggilan pada rentang ini.</p>
        ) : (
          <TableFrame label="Pemakaian per model">
            <thead>
              <tr>
                {["Model", "Untuk", "Panggilan", "Gagal", "Token masuk", "Token keluar", "Perkiraan biaya"].map((header) => (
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
                    <span className="block text-xs font-normal text-muted-foreground">{providerLabel(row.provider)}</span>
                  </th>
                  <td className={CELL}>{TASK_LABELS[row.task]}</td>
                  <td className={CELL}>{formatNumber(row.calls)}</td>
                  <td className={CELL}>{formatNumber(row.failed)}</td>
                  <td className={CELL}>{formatNumber(row.promptTokens)}</td>
                  <td className={CELL}>{formatNumber(row.completionTokens + row.thoughtTokens)}</td>
                  <td className={`${CELL} whitespace-nowrap`}>{formatCost(row)}</td>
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
  if (providers.length === 0) return null;
  return (
    <details className="rounded-2xl border border-border bg-card px-4 py-3 shadow-sm sm:px-6">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">Lihat biaya harian per penyedia</summary>
      <div className="mt-3">
        <TableFrame label="Biaya harian per penyedia">
          <thead>
            <tr>
              {["Tanggal", "Panggilan", ...providers.map(providerLabel), "Total"].map((header) => (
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
                  {formatDay(point.date)}
                </th>
                <td className={CELL}>{formatNumber(point.calls)}</td>
                {providers.map((provider) => (
                  <td key={provider} className={CELL}>
                    {point.costs[provider] > 0 ? formatUsd(point.costs[provider]) : NO_DATA}
                  </td>
                ))}
                <td className={CELL}>{point.total > 0 ? formatUsd(point.total) : NO_DATA}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </div>
    </details>
  );
}
