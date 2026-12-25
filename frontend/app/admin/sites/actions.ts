"use server";

import type { ActionResult } from "@/lib/action-result";
import { createSite, deleteSite, updateSite } from "@/lib/admin-api";
import type { MessageKey } from "@/lib/i18n/translator";
import { runAction, runValidatedAction } from "@/lib/server-action";
import type { Site } from "@/lib/types/admin";
import { newSiteSchema, siteSchema, type NewSiteFormValues, type SiteFormValues } from "@/lib/validators";

const fallback: MessageKey = "admin.sites.saveFailed";
// The web server keeps a copy of every site. A deleted one must not stay public.
const options = { fallback, revalidate: ["/admin/sites"], changesKnowledge: true };

export async function createSiteAction(values: NewSiteFormValues): Promise<ActionResult<Site>> {
  return runValidatedAction(newSiteSchema, values, createSite, { ...options, message: "admin.sites.created" });
}

export async function updateSiteAction(params: { id: string; values: SiteFormValues }): Promise<ActionResult<Site>> {
  return runValidatedAction(siteSchema, params.values, (values) => updateSite(params.id, values), {
    ...options,
    message: "admin.sites.updated",
  });
}

export async function deleteSiteAction(params: { id: string }): Promise<ActionResult<null>> {
  return runAction(() => deleteSite(params.id).then(() => null), { ...options, message: "admin.sites.deleted" });
}
