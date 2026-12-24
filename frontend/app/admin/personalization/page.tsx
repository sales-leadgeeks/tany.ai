import { PersonalizationPanel } from "@/components/admin/PersonalizationPanel";
import { fetchPersonalizationSummary } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";

import { getJobStatusAction } from "../integrations/actions";
import {
  reindexPersonalizationAction,
  resetPersonalizationAction,
  updatePersonalizationWeightAction,
} from "./actions";

export const generateMetadata = adminMetadata("/admin/personalization");

export default async function PersonalizationPage() {
  return (
    <PersonalizationPanel
      summary={await fetchPersonalizationSummary()}
      updateWeight={updatePersonalizationWeightAction}
      reindex={reindexPersonalizationAction}
      reset={resetPersonalizationAction}
      getJobStatus={getJobStatusAction}
    />
  );
}
