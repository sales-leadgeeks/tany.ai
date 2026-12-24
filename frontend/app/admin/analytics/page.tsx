import { AnalyticsDashboard } from "@/components/admin/analytics/AnalyticsDashboard";
import { adminMetadata } from "@/lib/admin-metadata";
import { requireAdminOrRedirect } from "@/lib/auth";
import { runsInstallation } from "@/lib/roles";

import { fetchAnalyticsAction } from "./actions";

export const generateMetadata = adminMetadata("/admin/analytics");

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function AnalyticsPage() {
  const user = await requireAdminOrRedirect();
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 6 * DAY_MS).toISOString().slice(0, 10);
  const result = await fetchAnalyticsAction({ from, to });

  return (
    <AnalyticsDashboard
      initialData={result.success ? result.data : null}
      initialError={result.success ? null : result.error}
      initialFetchedAt={now.toISOString()}
      defaultRange={{ from, to }}
      fetchAnalytics={fetchAnalyticsAction}
      canChangeModel={runsInstallation(user.roles)}
    />
  );
}
