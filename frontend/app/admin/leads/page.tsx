import { LeadsList } from "@/components/admin/LeadsList";
import { fetchLeads } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { readListParams, type RawSearchParams } from "@/lib/list-params";

import { deleteLeadAction } from "./actions";

export const generateMetadata = adminMetadata("/admin/leads");

export default async function LeadsPage({ searchParams }: { searchParams: RawSearchParams }) {
  const { q, page } = await readListParams(searchParams);
  const leads = await fetchLeads({ q, page });
  return <LeadsList leads={leads} deleteLead={deleteLeadAction} />;
}
