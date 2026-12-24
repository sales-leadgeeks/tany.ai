"use server";

import type { ActionResult } from "@/lib/action-result";
import { deleteLead } from "@/lib/admin-api";
import { runAction } from "@/lib/server-action";

export async function deleteLeadAction(id: string): Promise<ActionResult<null>> {
  return runAction(() => deleteLead(id).then(() => null), {
    fallback: "admin.leads.deleteFailed",
    revalidate: ["/admin/leads"],
    message: "admin.leads.deleted",
  });
}
