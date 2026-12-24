import { ExternalIntegrationView } from "@/components/admin/ExternalIntegrationView";
import { fetchExternalItems, fetchExternalSources } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { readListParams, type RawSearchParams } from "@/lib/list-params";

import {
  getJobStatusAction,
  syncExternalSourceAction,
  toggleExternalItemVisibilityAction,
} from "./actions";

export const generateMetadata = adminMetadata("/admin/integrations");

export default async function IntegrationsPage({ searchParams }: { searchParams: RawSearchParams }) {
  const { q, page, first } = await readListParams(searchParams);
  const kind = ["project", "service", "post"].find((value) => value === first("kind"));
  const visible = ["true", "false"].find((value) => value === first("visible"));
  const [sources, items] = await Promise.all([
    fetchExternalSources(),
    fetchExternalItems({ q, page, kind, visible }),
  ]);

  return (
    <ExternalIntegrationView
      initialSources={sources.items}
      initialItems={items}
      syncSource={syncExternalSourceAction}
      getJobStatus={getJobStatusAction}
      toggleItem={toggleExternalItemVisibilityAction}
    />
  );
}
