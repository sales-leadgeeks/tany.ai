"use server";

import type { ActionResult } from "@/lib/action-result";
import {
  reindexPersonalization,
  resetPersonalization,
  updatePersonalizationWeight,
  type BackgroundJob,
} from "@/lib/admin-api";
import { runAction } from "@/lib/server-action";

const revalidate = ["/admin/personalization"];

export async function reindexPersonalizationAction(): Promise<ActionResult<BackgroundJob>> {
  return runAction(reindexPersonalization, {
    revalidate,
    fallback: "insights.personalization.startFailed",
    message: "insights.personalization.started",
  });
}

export async function resetPersonalizationAction(): Promise<ActionResult<null>> {
  return runAction(() => resetPersonalization().then(() => null), {
    revalidate,
    fallback: "insights.personalization.removeFailed",
    message: "insights.personalization.removed",
  });
}

export async function updatePersonalizationWeightAction(weight: number): Promise<ActionResult<number>> {
  return runAction(() => updatePersonalizationWeight(Number(weight.toFixed(2))), {
    revalidate,
    fallback: "insights.personalization.weightFailed",
    message: "insights.personalization.weightSaved",
  });
}
