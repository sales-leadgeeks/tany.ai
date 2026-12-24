"use server";

import type { ActionResult } from "@/lib/action-result";
import { fetchAnalyticsEvents, fetchAnalyticsSummary, type AnalyticsFilter } from "@/lib/admin-api";
import { runAction } from "@/lib/server-action";
import type { AnalyticsEvent, AnalyticsSummary, PaginatedResponse } from "@/lib/types/admin";

export type AnalyticsData = {
  summary: AnalyticsSummary;
  events: PaginatedResponse<AnalyticsEvent>;
};

export async function fetchAnalyticsAction(filter: AnalyticsFilter): Promise<ActionResult<AnalyticsData>> {
  return runAction(
    async () => {
      const [summary, events] = await Promise.all([
        fetchAnalyticsSummary(filter),
        fetchAnalyticsEvents({ ...filter, limit: 25 }),
      ]);
      return { summary, events };
    },
    { fallback: "Gagal memuat data analitik." },
  );
}
