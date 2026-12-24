"use server";

import type { ActionResult } from "@/lib/action-result";
import { fetchAIUsage, fetchAnalyticsEvents, fetchAnalyticsSummary, type AnalyticsFilter } from "@/lib/admin-api";
import { runAction } from "@/lib/server-action";
import type { AIUsageSummary, AnalyticsEvent, AnalyticsSummary, PaginatedResponse } from "@/lib/types/admin";

export type AnalyticsData = {
  summary: AnalyticsSummary;
  events: PaginatedResponse<AnalyticsEvent>;
  usage: AIUsageSummary;
};

export async function fetchAnalyticsAction(filter: AnalyticsFilter): Promise<ActionResult<AnalyticsData>> {
  return runAction(
    async () => {
      const [summary, events, usage] = await Promise.all([
        fetchAnalyticsSummary(filter),
        fetchAnalyticsEvents({ ...filter, limit: 25 }),
        fetchAIUsage(filter),
      ]);
      return { summary, events, usage };
    },
    { fallback: "insights.analytics.loadFailed" },
  );
}
