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
    fallback: "Data gaya bicara gagal diperbarui.",
    message: "Pembaruan data gaya bicara dimulai.",
  });
}

export async function resetPersonalizationAction(): Promise<ActionResult<null>> {
  return runAction(() => resetPersonalization().then(() => null), {
    revalidate,
    fallback: "Data gaya bicara gagal dihapus.",
    message: "Data gaya bicara dihapus.",
  });
}

export async function updatePersonalizationWeightAction(weight: number): Promise<ActionResult<number>> {
  return runAction(() => updatePersonalizationWeight(Number(weight.toFixed(2))), {
    revalidate,
    fallback: "Bobot personalisasi gagal disimpan.",
    message: "Bobot personalisasi tersimpan.",
  });
}
