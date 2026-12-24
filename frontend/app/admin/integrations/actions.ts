"use server";

import type { ActionResult } from "@/lib/action-result";
import {
  fetchJob,
  setExternalItemVisibility,
  syncExternalSource,
  type BackgroundJob,
  type Job,
  type SyncOutcome,
} from "@/lib/admin-api";
import { isApiError } from "@/lib/api-client";
import { runAction } from "@/lib/server-action";
import type { ExternalItem } from "@/lib/types/admin";

export async function syncExternalSourceAction(id: string): Promise<ActionResult<BackgroundJob | SyncOutcome>> {
  return runAction(() => syncExternalSource(id), {
    fallback: "insights.integrations.syncFailed",
    revalidate: ["/admin/integrations", "/admin"],
    message: "insights.integrations.scheduled",
  });
}

// Polled every ~2s, so it must not revalidate. `data: null` means the API no
// longer knows the job (404).
export async function getJobStatusAction(id: string): Promise<ActionResult<Job | null>> {
  return runAction(
    () =>
      fetchJob(id).catch((error) => {
        if (isApiError(error) && error.status === 404) return null;
        throw error;
      }),
    { fallback: "insights.integrations.jobFailed" },
  );
}

export async function toggleExternalItemVisibilityAction(params: {
  id: string;
  visible: boolean;
}): Promise<ActionResult<ExternalItem>> {
  return runAction(() => setExternalItemVisibility(params.id, params.visible), {
    fallback: "insights.integrations.visibilityFailed",
    changesKnowledge: true,
    revalidate: ["/admin/integrations"],
  });
}
