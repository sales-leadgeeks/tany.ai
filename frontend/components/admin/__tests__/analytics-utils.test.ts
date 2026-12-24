import { describe, expect, it } from "vitest";

import type { AnalyticsSummary } from "@/lib/types/admin";

import { buildCostSeries, buildDailySeries, buildProviderRows, calculateSummaryMetrics } from "../analytics/utils";

const summary: AnalyticsSummary = {
  enabled: true,
  rangeStart: "2026-01-01T00:00:00Z",
  rangeEnd: "2026-01-03T00:00:00Z",
  totalChats: 10,
  avgResponseTime: 800,
  successRate: 0.9,
  uniqueUsers: 0,
  uniqueSessions: 6,
  conversions: 2,
  providerBreakdown: {
    openai: { totalChats: 2, avgResponseTime: 500, successRate: 1 },
    gemini: { totalChats: 8, avgResponseTime: 900, successRate: 0.875 },
  },
  daily: [
    { date: "2026-01-01T00:00:00Z", totalChats: 10, avgResponseTime: 800, successRate: 0.9, conversions: 1 },
    { date: "2026-01-03T00:00:00Z", totalChats: 0, avgResponseTime: 0, successRate: 0, conversions: 1 },
  ],
};

describe("calculateSummaryMetrics", () => {
  it("derives the conversion rate", () => {
    expect(calculateSummaryMetrics(summary)).toMatchObject({ chats: 10, conversionRate: 0.2, uniqueSessions: 6, hasData: true });
  });

  it("handles missing and empty data", () => {
    expect(calculateSummaryMetrics(null)).toMatchObject({ chats: 0, conversionRate: 0, hasData: false });
  });
});

describe("buildDailySeries", () => {
  it("fills the days the API leaves out", () => {
    const points = buildDailySeries(summary, "2026-01-01", "2026-01-03");
    expect(points.map((point) => [point.date, point.totalChats])).toEqual([
      ["2026-01-01", 10],
      ["2026-01-02", 0],
      ["2026-01-03", 0],
    ]);
  });

  it("has no success rate for days without chats", () => {
    const points = buildDailySeries(summary, "2026-01-01", "2026-01-03");
    expect(points.map((point) => point.successRate)).toEqual([0.9, null, null]);
    expect(points[2].conversions).toBe(1);
  });

  it("returns nothing for an incomplete or reversed range", () => {
    expect(buildDailySeries(summary, "", "2026-01-03")).toEqual([]);
    expect(buildDailySeries(summary, "2026-01-03", "2026-01-01")).toEqual([]);
  });
});

describe("buildProviderRows", () => {
  it("sorts by volume and computes the share", () => {
    expect(buildProviderRows(summary).map((row) => [row.provider, row.share])).toEqual([
      ["gemini", 0.8],
      ["openai", 0.2],
    ]);
    expect(buildProviderRows(null)).toEqual([]);
  });
});

describe("buildCostSeries", () => {
  const totals = { calls: 1, failed: 0, promptTokens: 0, cachedTokens: 0, completionTokens: 0, thoughtTokens: 0, unpriced: 0 };

  it("has a value for every provider on every day", () => {
    const usage = {
      rangeStart: "",
      rangeEnd: "",
      totals: { ...totals, costUsd: 0 },
      models: [],
      daily: [
        { ...totals, date: "2026-01-01T00:00:00Z", provider: "openai", costUsd: 1 },
        { ...totals, date: "2026-01-03T00:00:00Z", provider: "gemini", costUsd: 2 },
        { ...totals, date: "2026-01-03T00:00:00Z", provider: "openai", costUsd: 3 },
      ],
    };
    expect(buildCostSeries(usage, "2026-01-01", "2026-01-03")).toEqual({
      providers: ["gemini", "openai"],
      points: [
        { date: "2026-01-01", total: 1, calls: 1, costs: { gemini: 0, openai: 1 } },
        { date: "2026-01-02", total: 0, calls: 0, costs: { gemini: 0, openai: 0 } },
        { date: "2026-01-03", total: 5, calls: 2, costs: { gemini: 2, openai: 3 } },
      ],
    });
  });
});
