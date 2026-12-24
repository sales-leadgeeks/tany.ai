"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";

import type { AnalyticsData } from "@/app/admin/analytics/actions";
import type { ActionResult } from "@/lib/action-result";
import type { AnalyticsFilter } from "@/lib/admin-api";
import { formatDateTime, formatDay, formatDuration, formatNumber, formatPercent, formatTime } from "@/lib/format";
import type { AnalyticsEvent } from "@/lib/types/admin";

import { Badge } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { Field } from "../ui/field";
import { Input } from "../ui/input";
import { Pagination } from "../ui/pagination";
import { Select } from "../ui/select";
import { STATUS_TONES } from "../ui/status-message";
import { buildDailySeries, buildProviderRows, calculateSummaryMetrics, type DailyPoint, type ProviderPoint } from "./utils";

// The chart library is large and only this page needs it.
const TimeSeriesChart = dynamic(() => import("./TimeSeriesChart"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />,
});

const AUTO_REFRESH_INTERVAL = 5 * 60 * 1000;
const REFRESH_FALLBACK_ERROR = "Gagal memuat data analitik.";
const NO_DATA = "–";

type FilterState = { from: string; to: string; provider: string; source: string; page: number };

type AnalyticsDashboardProps = {
  initialData: AnalyticsData | null;
  initialError?: string | null;
  initialFetchedAt: string;
  defaultRange: { from: string; to: string };
  fetchAnalytics: (filter: AnalyticsFilter) => Promise<ActionResult<AnalyticsData>>;
};

export function AnalyticsDashboard({
  initialData,
  initialError = null,
  initialFetchedAt,
  defaultRange,
  fetchAnalytics,
}: AnalyticsDashboardProps) {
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
      result = { success: false, error: REFRESH_FALLBACK_ERROR };
    }
    // Ignore an answer that a newer filter has overtaken.
    if (request !== latestRequest.current) return;
    if (result.success) {
      setData(result.data);
      setLastUpdated(new Date().toISOString());
      setError(null);
    } else {
      setError(result.error || REFRESH_FALLBACK_ERROR);
    }
    setLoading(false);
  }, [filters, fetchAnalytics]);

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
          <p className="font-semibold">Analitik sedang nonaktif, jadi chat baru tidak dihitung.</p>
          <p>
            Untuk mengaktifkannya, set <code className="font-mono">ENABLE_ANALYTICS=true</code> di environment API, lalu
            restart API. Data yang sudah tercatat tetap tampil di bawah.
          </p>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${STATUS_TONES.error}`}>
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={loading}>
            Coba lagi
          </Button>
        </div>
      ) : null}

      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Dari">
            <Input type="date" max={filters.to} value={filters.from} onChange={(event) => setFilter({ from: event.target.value })} />
          </Field>
          <Field label="Sampai">
            <Input type="date" min={filters.from} value={filters.to} onChange={(event) => setFilter({ to: event.target.value })} />
          </Field>
          <Field label="Penyedia AI">
            <Select value={filters.provider} onChange={(event) => setFilter({ provider: event.target.value })}>
              <option value="">Semua</option>
              {[...new Set([filters.provider, ...providers.map((row) => row.provider)])].filter(Boolean).map((provider) => (
                <option key={provider} value={provider}>
                  {provider}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sumber">
            <Input placeholder="Contoh: web" value={filters.source} onChange={(event) => setFilter({ source: event.target.value })} />
          </Field>
        </div>
        <p className="mt-4 text-xs text-muted-foreground" aria-live="polite">
          {loading ? "Memuat data…" : `Diperbarui ${formatTime(lastUpdated)}, otomatis setiap 5 menit.`}
          {error ? <span data-testid="analytics-stale"> Data di bawah mungkin sudah usang.</span> : null}
        </p>
      </Card>

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Chat" value={formatNumber(metrics.chats)} detail={`${formatNumber(metrics.uniqueSessions)} percakapan`} />
        <Metric label="Rata-rata waktu respons" value={metrics.hasData ? formatDuration(metrics.avgResponse) : NO_DATA} />
        <Metric
          label="Dijawab penyedia AI"
          value={metrics.hasData ? formatPercent(metrics.successRate) : NO_DATA}
          detail="Sisanya memakai jawaban cadangan"
        />
        <Metric
          label="Lead"
          value={formatNumber(metrics.conversions)}
          detail={metrics.hasData ? `${formatPercent(metrics.conversionRate)} dari jumlah chat` : undefined}
        />
      </dl>

      <div className="grid gap-6 xl:grid-cols-3">
        <ChartCard title="Chat per hari" empty={!daily.some((point) => point.totalChats > 0)}>
          <TimeSeriesChart data={daily} dataKey="totalChats" name="Chat" kind="bar" formatValue={formatNumber} />
        </ChartCard>
        <ChartCard title="Dijawab penyedia AI" empty={!daily.some((point) => point.successRate !== null)}>
          <TimeSeriesChart data={daily} dataKey="successRate" name="Dijawab penyedia AI" kind="line" formatValue={formatPercent} domain={[0, 1]} />
        </ChartCard>
        <ChartCard
          title="Lead per hari"
          empty={!daily.some((point) => point.conversions > 0)}
          actions={
            <ButtonLink href="/admin/leads" variant="secondary" size="sm">
              Buka lead
            </ButtonLink>
          }
        >
          <TimeSeriesChart data={daily} dataKey="conversions" name="Lead" kind="bar" formatValue={formatNumber} />
        </ChartCard>
      </div>

      <DailyTable points={daily} />
      <ProviderTable rows={providers} />

      <Card
        title="Log interaksi"
        actions={
          <ButtonLink href="/admin/chats" variant="secondary" size="sm">
            Baca percakapan
          </ButtonLink>
        }
      >
        <EventsTable events={data?.events.items ?? []} />
        {data ? (
          <div className="mt-4">
            <Pagination {...data.events} itemLabel="interaksi" disabled={loading} onPageChange={(page) => setFilter({ page })} />
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold text-foreground">{value}</dd>
      {detail ? <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd> : null}
    </div>
  );
}

function ChartCard({ title, empty, actions, children }: { title: string; empty: boolean; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} actions={actions}>
      <div className="h-52 w-full min-w-0">
        {empty ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            Belum ada data untuk rentang ini
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}

const CELL = "px-3 py-2";
const HEAD = `${CELL} text-left font-semibold text-muted-foreground`;

function TableFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Focusable so keyboard users can scroll it sideways on narrow screens.
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <table className="min-w-full text-sm text-foreground">{children}</table>
    </div>
  );
}

/** The numbers behind the charts, for anyone who cannot read them off a chart. */
function DailyTable({ points }: { points: DailyPoint[] }) {
  return (
    <details className="rounded-2xl border border-border bg-card px-4 py-3 shadow-sm sm:px-6">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">Lihat angka harian</summary>
      <div className="mt-3">
        <TableFrame label="Angka harian">
          <thead>
            <tr>
              {["Tanggal", "Chat", "Dijawab penyedia AI", "Lead"].map((header) => (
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
                <td className={CELL}>{formatNumber(point.totalChats)}</td>
                <td className={CELL}>{point.successRate === null ? NO_DATA : formatPercent(point.successRate)}</td>
                <td className={CELL}>{formatNumber(point.conversions)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </div>
    </details>
  );
}

function ProviderTable({ rows }: { rows: ProviderPoint[] }) {
  return (
    <Card title="Penyedia AI">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada data untuk rentang ini.</p>
      ) : (
        <TableFrame label="Penyedia AI">
          <thead>
            <tr>
              {["Penyedia", "Porsi", "Chat", "Berhasil", "Waktu respons"].map((header) => (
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
                  {row.provider}
                </th>
                <td className={`${CELL} w-1/3 min-w-32`}>
                  <span aria-hidden="true" className="block h-3 rounded-r bg-[var(--chart-1)]" style={{ width: `${Math.max(row.share * 100, 1)}%` }} />
                  <span className="sr-only">{formatPercent(row.share)}</span>
                </td>
                <td className={CELL}>{formatNumber(row.totalChats)}</td>
                <td className={CELL}>{formatPercent(row.successRate)}</td>
                <td className={CELL}>{formatDuration(row.avgResponseTime)}</td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}
    </Card>
  );
}

function EventsTable({ events }: { events: AnalyticsEvent[] }) {
  if (events.length === 0) {
    return <p className="text-sm text-muted-foreground">Belum ada interaksi pada rentang ini.</p>;
  }
  return (
    <TableFrame label="Log interaksi">
      <thead>
        <tr>
          {["Waktu", "Jenis", "Sumber", "Penyedia AI", "Waktu respons", "Hasil"].map((header) => (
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
              <td className={`${CELL} whitespace-nowrap`}>{formatDateTime(event.timestamp)}</td>
              <td className={CELL}>{isChat ? "Chat" : event.eventType === "lead" ? "Lead" : event.eventType}</td>
              <td className={CELL}>{event.source}</td>
              <td className={CELL}>{isChat ? event.provider : NO_DATA}</td>
              <td className={CELL}>{isChat ? formatDuration(event.durationMs) : NO_DATA}</td>
              <td className={CELL}>
                <Badge tone={event.success ? "success" : "warning"}>{event.success ? "Berhasil" : "Jawaban cadangan"}</Badge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
