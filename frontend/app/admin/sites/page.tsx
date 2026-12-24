import { notFound } from "next/navigation";

import { SitesManager } from "@/components/admin/SitesManager";
import { fetchSites } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { requireInstallationAdmin } from "@/lib/auth";
import { isMultiTenant } from "@/lib/site";

import { createSiteAction, deleteSiteAction, updateSiteAction } from "./actions";

export const generateMetadata = adminMetadata("/admin/sites");

export default async function SitesPage() {
  if (!isMultiTenant()) notFound();
  await requireInstallationAdmin();
  return (
    <SitesManager
      sites={await fetchSites()}
      createSite={createSiteAction}
      updateSite={updateSiteAction}
      deleteSite={deleteSiteAction}
    />
  );
}
