import type { AIUsageSummary, AnalyticsSummary } from "@/lib/types/admin";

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

/** Every day in the range as YYYY-MM-DD. The API leaves out days without data. */
function daysBetween(from: string, to: string): string[] {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];
  const count = Math.min(Math.floor((end - start) / DAY_MS) + 1, MAX_DAYS);
  return Array.from({ length: count }, (_, index) => new Date(start + index * DAY_MS).toISOString().slice(0, 10));
}

export function buildDailySeries(summary: AnalyticsSummary | null, from: string, to: string): DailyPoint[] {
  const byDay = new Map((summary?.daily ?? []).map((item) => [item.date.slice(0, 10), item]));
  return daysBetween(from, to).map((date) => {
    const item = byDay.get(date);
    return {
      date,
      totalChats: item?.totalChats ?? 0,
      successRate: item && item.totalChats > 0 ? item.successRate : null,
      conversions: item?.conversions ?? 0,
    };
  });
}

/** Cost per day with one property per provider, e.g. { date, openai: 0.02 }. */
export type CostPoint = { date: string; total: number; calls: number; costs: Record<string, number> };

export function buildCostSeries(usage: AIUsageSummary, from: string, to: string): { providers: string[]; points: CostPoint[] } {
  const providers = [...new Set(usage.daily.map((item) => item.provider))].sort();
  const points = daysBetween(from, to).map((date) => {
    const items = usage.daily.filter((item) => item.date.slice(0, 10) === date);
    return {
      date,
      total: items.reduce((sum, item) => sum + item.costUsd, 0),
      calls: items.reduce((sum, item) => sum + item.calls, 0),
      costs: Object.fromEntries(providers.map((provider) => [provider, items.find((item) => item.provider === provider)?.costUsd ?? 0])),
    };
  });
  return { providers, points };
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
