import type { AnalyticsSummary } from "@/lib/types/admin";

export type SummaryMetrics = {
  chats: number;
  avgResponse: number;
  successRate: number;
  conversions: number;
  uniqueSessions: number;
  conversionRate: number;
  hasData: boolean;
};

export type DailyPoint = {
  date: string;
  totalChats: number;
  /** Null on days without chats: there is no rate to show, and it is not zero. */
  successRate: number | null;
  conversions: number;
};

export type ProviderPoint = {
  provider: string;
  totalChats: number;
  /** Share of all chats in the range. */
  share: number;
  successRate: number;
  avgResponseTime: number;
};

export function calculateSummaryMetrics(summary?: AnalyticsSummary | null): SummaryMetrics {
  const chats = summary?.totalChats ?? 0;
  const conversions = summary?.conversions ?? 0;
  return {
    chats,
    avgResponse: summary?.avgResponseTime ?? 0,
    successRate: summary?.successRate ?? 0,
    conversions,
    uniqueSessions: summary?.uniqueSessions ?? 0,
    conversionRate: chats === 0 ? 0 : conversions / chats,
    hasData: chats > 0,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;

/** One point per day in the range. The API leaves out days without events. */
export function buildDailySeries(summary: AnalyticsSummary | null, from: string, to: string): DailyPoint[] {
  const byDay = new Map((summary?.daily ?? []).map((item) => [item.date.slice(0, 10), item]));
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];

  const points: DailyPoint[] = [];
  for (let time = start; time <= end && points.length < MAX_DAYS; time += DAY_MS) {
    const date = new Date(time).toISOString().slice(0, 10);
    const item = byDay.get(date);
    points.push({
      date,
      totalChats: item?.totalChats ?? 0,
      successRate: item && item.totalChats > 0 ? item.successRate : null,
      conversions: item?.conversions ?? 0,
    });
  }
  return points;
}

export function buildProviderRows(summary?: AnalyticsSummary | null): ProviderPoint[] {
  const total = summary?.totalChats ?? 0;
  return Object.entries(summary?.providerBreakdown ?? {})
    .map(([provider, stats]) => ({
      provider,
      totalChats: stats.totalChats,
      share: total === 0 ? 0 : stats.totalChats / total,
      successRate: stats.successRate,
      avgResponseTime: stats.avgResponseTime,
    }))
    .sort((a, b) => b.totalChats - a.totalChats || a.provider.localeCompare(b.provider));
}
