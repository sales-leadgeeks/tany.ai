"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AnalyticsData } from "@/app/admin/analytics/actions";
import type { ActionResult } from "@/lib/action-result";
import type { AnalyticsFilter } from "@/lib/admin-api";
import { providerLabel } from "@/lib/ai";
import { useI18n } from "@/lib/i18n/client";
import { code, rich } from "@/lib/i18n/rich";
import type { AnalyticsEvent } from "@/lib/types/admin";

import { Badge } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { Field } from "../ui/field";
import { Input } from "../ui/input";
import { Pagination } from "../ui/pagination";
import { Select } from "../ui/select";
import { STATUS_TONES } from "../ui/status-message";
import { CELL, ChartCard, HEAD, Metric, NO_DATA, TableFrame, TimeSeriesChart } from "./parts";
import { UsageSection } from "./UsageSection";
import { buildDailySeries, buildProviderRows, calculateSummaryMetrics, type DailyPoint, type ProviderPoint } from "./utils";

const AUTO_REFRESH_INTERVAL = 5 * 60 * 1000;

type FilterState = { from: string; to: string; provider: string; source: string; page: number };

type AnalyticsDashboardProps = {
  initialData: AnalyticsData | null;
  initialError?: string | null;
  initialFetchedAt: string;
  defaultRange: { from: string; to: string };
  fetchAnalytics: (filter: AnalyticsFilter) => Promise<ActionResult<AnalyticsData>>;
  /** False for the admin of a single site, who cannot choose the AI model. */
  canChangeModel?: boolean;
};

export function AnalyticsDashboard({
  initialData,
  initialError = null,
  initialFetchedAt,
  defaultRange,
  fetchAnalytics,
  canChangeModel = true,
}: AnalyticsDashboardProps) {
  const { t, format } = useI18n();
  const [filters, setFilters] = useState<FilterState>({ ...defaultRange, provider: "", source: "", page: 1 });
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [lastUpdated, setLastUpdated] = useState(initialFetchedAt);
  const initialLoad = useRef(true);
  const latestRequest = useRef(0);

  const summary = data?.summary ?? null;
  const metrics = useMemo(() => calculateSummaryMetrics(summary), [summary]);
  const daily = useMemo(() => buildDailySeries(summary, filters.from, filters.to), [summary, filters.from, filters.to]);
  const providers = useMemo(() => buildProviderRows(summary), [summary]);

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    let result: ActionResult<AnalyticsData>;
    try {
      result = await fetchAnalytics({
        from: filters.from,
        to: filters.to,
        provider: filters.provider || undefined,
        source: filters.source.trim() || undefined,
        page: filters.page,
      });
    } catch {
      result = { success: false, error: t("insights.analytics.loadFailed") };
    }
    // Ignore an answer that a newer filter has overtaken.
    if (request !== latestRequest.current) return;
    if (result.success) {
      setData(result.data);
      setLastUpdated(new Date().toISOString());
      setError(null);
    } else {
      setError(result.error || t("insights.analytics.loadFailed"));
    }
    setLoading(false);
  }, [filters, fetchAnalytics, t]);

  useEffect(() => {
    if (initialLoad.current) {
      initialLoad.current = false;
      return;
    }
    // Wait for a pause, so typing a source does not send one request per letter.
    const timer = setTimeout(() => void refresh(), 300);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => void refresh(), AUTO_REFRESH_INTERVAL);
    return () => clearInterval(id);
  }, [refresh]);

  const setFilter = (changes: Partial<FilterState>) => setFilters((current) => ({ ...current, page: 1, ...changes }));

  return (
    <div className="space-y-6" aria-busy={loading}>
      {summary && !summary.enabled ? (
        <div role="note" className={`space-y-2 rounded-2xl border p-4 text-sm ${STATUS_TONES.warning}`}>
          <p className="font-semibold">{t("insights.analytics.disabledTitle")}</p>
          <p>{rich(t("insights.analytics.disabledHint"), { code })}</p>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${STATUS_TONES.error}`}>
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={loading}>
            {t("common.retry")}
          </Button>
        </div>
      ) : null}

      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("insights.analytics.from")}>
            <Input type="date" max={filters.to} value={filters.from} onChange={(event) => setFilter({ from: event.target.value })} />
          </Field>
          <Field label={t("insights.analytics.to")}>
            <Input type="date" min={filters.from} value={filters.to} onChange={(event) => setFilter({ to: event.target.value })} />
          </Field>
          <Field label={t("insights.analytics.provider")}>
            <Select value={filters.provider} onChange={(event) => setFilter({ provider: event.target.value })}>
              <option value="">{t("insights.analytics.all")}</option>
              {[...new Set([filters.provider, ...providers.map((row) => row.provider)])].filter(Boolean).map((provider) => (
                <option key={provider} value={provider}>
                  {providerLabel(t, provider)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("insights.analytics.source")}>
            <Input placeholder={t("insights.analytics.sourceExample")} value={filters.source} onChange={(event) => setFilter({ source: event.target.value })} />
          </Field>
        </div>
        <p className="mt-4 text-xs text-muted-foreground" aria-live="polite">
          {loading ? t("insights.analytics.loading") : t("insights.analytics.refreshed", { time: format.time(lastUpdated) })}
          {error ? <span data-testid="analytics-stale"> {t("insights.analytics.stale")}</span> : null}
        </p>
      </Card>

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label={t("insights.analytics.chats")} value={format.number(metrics.chats)} detail={t("insights.analytics.sessions", { count: metrics.uniqueSessions })} />
        <Metric label={t("insights.analytics.averageTime")} value={metrics.hasData ? format.duration(metrics.avgResponse) : NO_DATA} />
        <Metric
          label={t("insights.analytics.answered")}
          value={metrics.hasData ? format.percent(metrics.successRate) : NO_DATA}
          detail={t("insights.analytics.answeredHint")}
        />
        <Metric
          label={t("insights.analytics.leads")}
          value={format.number(metrics.conversions)}
          detail={metrics.hasData ? t("insights.analytics.conversion", { share: format.percent(metrics.conversionRate) }) : undefined}
        />
      </dl>

      <div className="grid gap-6 xl:grid-cols-3">
        <ChartCard title={t("insights.analytics.chatsPerDay")} empty={!daily.some((point) => point.totalChats > 0)}>
          <TimeSeriesChart data={daily} series={[{ dataKey: "totalChats", name: t("insights.analytics.chats") }]} kind="bar" formatValue={format.number} wholeNumbers />
        </ChartCard>
        <ChartCard title={t("insights.analytics.answered")} empty={!daily.some((point) => point.successRate !== null)}>
          <TimeSeriesChart data={daily} series={[{ dataKey: "successRate", name: t("insights.analytics.answered") }]} kind="line" formatValue={format.percent} domain={[0, 1]} />
        </ChartCard>
        <ChartCard
          title={t("insights.analytics.leadsPerDay")}
          empty={!daily.some((point) => point.conversions > 0)}
          actions={
            <ButtonLink href="/admin/leads" variant="secondary" size="sm">
              {t("insights.analytics.openLeads")}
            </ButtonLink>
          }
        >
          <TimeSeriesChart data={daily} series={[{ dataKey: "conversions", name: t("insights.analytics.leads") }]} kind="bar" formatValue={format.number} wholeNumbers />
        </ChartCard>
      </div>

      <DailyTable points={daily} />
      <ProviderTable rows={providers} />
      {data ? <UsageSection canChangeModel={canChangeModel} usage={data.usage} from={filters.from} to={filters.to} /> : null}

      <Card
        title={t("insights.analytics.log")}
        actions={
          <ButtonLink href="/admin/chats" variant="secondary" size="sm">
            {t("insights.analytics.readChats")}
          </ButtonLink>
        }
      >
        <EventsTable events={data?.events.items ?? []} />
        {data ? (
          <div className="mt-4">
            <Pagination {...data.events} itemLabel={t("insights.analytics.interactions")} disabled={loading} onPageChange={(page) => setFilter({ page })} />
          </div>
        ) : null}
      </Card>
    </div>
  );
}

/** The numbers behind the charts, for anyone who cannot read them off a chart. */
function DailyTable({ points }: { points: DailyPoint[] }) {
  const { t, format } = useI18n();
  return (
    <details className="rounded-2xl border border-border bg-card px-4 py-3 shadow-sm sm:px-6">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">{t("insights.analytics.dailyNumbers")}</summary>
      <div className="mt-3">
        <TableFrame label={t("insights.analytics.daily")}>
          <thead>
            <tr>
              {[t("insights.analytics.date"), t("insights.analytics.chats"), t("insights.analytics.answered"), t("insights.analytics.leads")].map((header) => (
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
                <td className={CELL}>{format.number(point.totalChats)}</td>
                <td className={CELL}>{point.successRate === null ? NO_DATA : format.percent(point.successRate)}</td>
                <td className={CELL}>{format.number(point.conversions)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </div>
    </details>
  );
}

function ProviderTable({ rows }: { rows: ProviderPoint[] }) {
  const { t, format } = useI18n();
  return (
    <Card title={t("insights.analytics.provider")}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("insights.analytics.noData")}</p>
      ) : (
        <TableFrame label={t("insights.analytics.provider")}>
          <thead>
            <tr>
              {[t("insights.analytics.provider"), t("insights.analytics.share"), t("insights.analytics.chats"), t("insights.analytics.succeeded"), t("insights.analytics.time")].map((header) => (
                <th key={header} scope="col" className={HEAD}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.provider}>
                <th scope="row" className={`${CELL} text-left font-medium`}>
                  {providerLabel(t, row.provider)}
                </th>
                <td className={`${CELL} w-1/3 min-w-32`}>
                  <span aria-hidden="true" className="block h-3 rounded-r bg-[var(--chart-1)]" style={{ width: `${Math.max(row.share * 100, 1)}%` }} />
                  <span className="sr-only">{format.percent(row.share)}</span>
                </td>
                <td className={CELL}>{format.number(row.totalChats)}</td>
                <td className={CELL}>{format.percent(row.successRate)}</td>
                <td className={CELL}>{format.duration(row.avgResponseTime)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}
    </Card>
  );
}

function EventsTable({ events }: { events: AnalyticsEvent[] }) {
  const { t, format } = useI18n();
  if (events.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("insights.analytics.noInteractions")}</p>;
  }
  return (
    <TableFrame label={t("insights.analytics.log")}>
      <thead>
        <tr>
          {[t("insights.analytics.when"), t("insights.analytics.type"), t("insights.analytics.source"), t("insights.analytics.provider"), t("insights.analytics.time"), t("insights.analytics.result")].map((header) => (
            <th key={header} scope="col" className={HEAD}>
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {events.map((event) => {
          const isChat = event.eventType === "chat";
          return (
            <tr key={event.id}>
              <td className={`${CELL} whitespace-nowrap`}>{format.dateTime(event.timestamp)}</td>
              <td className={CELL}>{isChat ? t("insights.analytics.chat") : event.eventType === "lead" ? t("insights.analytics.lead") : event.eventType}</td>
              <td className={CELL}>{event.source}</td>
              <td className={CELL}>{isChat ? providerLabel(t, event.provider) : NO_DATA}</td>
              <td className={CELL}>{isChat ? format.duration(event.durationMs) : NO_DATA}</td>
              <td className={CELL}>
                <Badge tone={event.success ? "success" : "warning"}>{event.success ? t("insights.analytics.success") : t("insights.analytics.backup")}</Badge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
