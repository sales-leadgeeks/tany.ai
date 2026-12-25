"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";

import type { AnalyticsData } from "@/app/admin/analytics/actions";
import type { ActionResult } from "@/lib/action-result";
import type { AnalyticsFilter } from "@/lib/admin-api";
import { providerLabel } from "@/lib/ai";
import { useI18n } from "@/lib/i18n/client";
import { homePath } from "@/lib/i18n/config";
import { code, rich } from "@/lib/i18n/rich";
import type { AnalyticsEvent } from "@/lib/types/admin";

import { Badge } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Section } from "../ui/section";
import { Field } from "../ui/field";
import { Input } from "../ui/input";
import { Pagination } from "../ui/pagination";
import { Select } from "../ui/select";
import { Notice } from "../ui/status-message";
import { CELL, ChartFrame, Figure, Figures, Head, More, NO_DATA, NUMBER, Numbers, ROW, TableFrame, TimeSeriesChart, WIDE } from "./parts";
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
    <div className="space-y-12" aria-busy={loading}>
      <div className="space-y-4">
        {summary && !summary.enabled ? (
          <div role="note">
            <Notice tone="warning">
              <p className="font-semibold">{t("insights.analytics.disabledTitle")}</p>
              <p>{rich(t("insights.analytics.disabledHint"), { code })}</p>
            </Notice>
          </div>
        ) : null}

        {error ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Notice tone="error">{error}</Notice>
            <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={loading}>
              {t("common.retry")}
            </Button>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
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
        <p className="text-fine text-ink-2" aria-live="polite">
          {loading ? t("insights.analytics.loading") : data ? t("insights.analytics.refreshed", { time: format.time(lastUpdated) }) : null}
          {error && data ? <span data-testid="analytics-stale"> {t("insights.analytics.stale")}</span> : null}
        </p>
      </div>

      {/* Without data there is nothing to say: zeros would read as "nobody asked". */}
      {data ? (
        <>
          <div className="space-y-10">
            <Figures>
              <Figure lead label={t("insights.analytics.chats")} value={format.number(metrics.chats)} detail={t("insights.analytics.sessions", { count: metrics.uniqueSessions })} />
              <Figure
                lead
                label={t("insights.analytics.leads")}
                value={format.number(metrics.conversions)}
                detail={metrics.hasData ? t("insights.analytics.conversion", { share: format.percent(metrics.conversionRate) }) : undefined}
              />
              <Figure label={t("insights.analytics.averageTime")} value={metrics.hasData ? format.duration(metrics.avgResponse) : NO_DATA} />
              <Figure
                label={t("insights.analytics.answered")}
                value={metrics.hasData ? format.percent(metrics.successRate) : NO_DATA}
                detail={t("insights.analytics.answeredHint")}
              />
            </Figures>

            <div className="grid gap-x-10 gap-y-8 xl:grid-cols-3">
              <ChartFrame title={t("insights.analytics.chatsPerDay")} empty={!daily.some((point) => point.totalChats > 0)}>
                <TimeSeriesChart data={daily} dataKey="totalChats" name={t("insights.analytics.chats")} kind="bar" formatValue={format.number} wholeNumbers />
              </ChartFrame>
              <ChartFrame title={t("insights.analytics.answered")} empty={!daily.some((point) => point.successRate !== null)}>
                <TimeSeriesChart data={daily} dataKey="successRate" name={t("insights.analytics.answered")} kind="line" formatValue={format.percent} domain={[0, 1]} />
              </ChartFrame>
              <ChartFrame
                title={t("insights.analytics.leadsPerDay")}
                empty={!daily.some((point) => point.conversions > 0)}
                actions={<More href="/admin/leads">{t("insights.analytics.openLeads")}</More>}
              >
                <TimeSeriesChart data={daily} dataKey="conversions" name={t("insights.analytics.leads")} kind="bar" formatValue={format.number} wholeNumbers />
              </ChartFrame>
            </div>
            <DailyTable points={daily} />
          </div>

          <ProviderTable rows={providers} />
          <UsageSection canChangeModel={canChangeModel} usage={data.usage} from={filters.from} to={filters.to} />

          <Section title={t("insights.analytics.log")} actions={<More href="/admin/chats">{t("insights.analytics.readChats")}</More>}>
            <EventsTable events={data.events.items} />
            <Pagination {...data.events} itemLabel={t("insights.analytics.interactions")} disabled={loading} onPageChange={(page) => setFilter({ page })} />
          </Section>
        </>
      ) : null}
    </div>
  );
}

function DailyTable({ points }: { points: DailyPoint[] }) {
  const { t, format } = useI18n();
  return (
    <Numbers summary={t("insights.analytics.dailyNumbers")}>
        <TableFrame label={t("insights.analytics.daily")}>
          <Head texts={[t("insights.analytics.date")]} numbers={[t("insights.analytics.chats"), t("insights.analytics.answered"), t("insights.analytics.leads")]} />
          <tbody>
            {points.map((point) => (
              <tr key={point.date} className={ROW}>
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  {format.day(point.date)}
                </th>
                <td className={clsx(CELL, NUMBER)}>{format.number(point.totalChats)}</td>
                <td className={clsx(CELL, NUMBER)}>{point.successRate === null ? NO_DATA : format.percent(point.successRate)}</td>
                <td className={clsx(CELL, NUMBER)}>{format.number(point.conversions)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
    </Numbers>
  );
}

function ProviderTable({ rows }: { rows: ProviderPoint[] }) {
  const { t, format } = useI18n();
  return (
    <Section title={t("insights.analytics.provider")}>
      {rows.length === 0 ? (
        <p className="text-ink-2">{t("insights.analytics.noData")}</p>
      ) : (
        <TableFrame label={t("insights.analytics.provider")}>
          <Head texts={[t("insights.analytics.provider"), { title: t("insights.analytics.share"), className: WIDE }]} numbers={[t("insights.analytics.chats"), t("insights.analytics.succeeded"), t("insights.analytics.time")]} />
          <tbody>
            {rows.map((row) => (
              <tr key={row.provider} className={ROW}>
                <th scope="row" className={`${CELL} text-left font-semibold`}>
                  {providerLabel(t, row.provider)}
                </th>
                <td className={clsx(CELL, WIDE, "w-1/3 min-w-32")}>
                  <span aria-hidden="true" className="mt-1 block h-2.5 rounded-mark bg-ink" style={{ width: `${Math.max(row.share * 100, 1)}%` }} />
                  <span className="sr-only">{format.percent(row.share)}</span>
                </td>
                <td className={clsx(CELL, NUMBER)}>{format.number(row.totalChats)}</td>
                <td className={clsx(CELL, NUMBER)}>{format.percent(row.successRate)}</td>
                <td className={clsx(CELL, NUMBER)}>{format.duration(row.avgResponseTime)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}
    </Section>
  );
}

function EventsTable({ events }: { events: AnalyticsEvent[] }) {
  const { t, format, locale } = useI18n();
  if (events.length === 0) {
    return (
      <EmptyState
        title={t("insights.analytics.noInteractions")}
        action={
          <ButtonLink href={homePath(locale)} variant="secondary">
            {t("admin.chats.tryIt")}
          </ButtonLink>
        }
      >
        {t("insights.analytics.noInteractionsHint")}
      </EmptyState>
    );
  }
  return (
    <TableFrame label={t("insights.analytics.log")}>
      <Head texts={[t("insights.analytics.when"), t("insights.analytics.result"), t("insights.analytics.type"), t("insights.analytics.provider"), t("insights.analytics.time"), t("insights.analytics.source")]} numbers={[]} />
      <tbody>
        {events.map((event) => {
          const isChat = event.eventType === "chat";
          return (
            <tr key={event.id} className={ROW}>
              <td className={CELL}>{format.dateTime(event.timestamp)}</td>
              <td className={CELL}>
                <Badge attention={!event.success}>{event.success ? t("insights.analytics.success") : t("insights.analytics.backup")}</Badge>
              </td>
              <td className={CELL}>{isChat ? t("insights.analytics.chat") : event.eventType === "lead" ? t("insights.analytics.lead") : event.eventType}</td>
              <td className={CELL}>{isChat ? providerLabel(t, event.provider) : NO_DATA}</td>
              <td className={CELL}>{isChat ? format.duration(event.durationMs) : NO_DATA}</td>
              <td className={CELL}>{event.source}</td>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
