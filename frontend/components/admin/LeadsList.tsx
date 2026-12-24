"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import type { Lead, PaginatedResponse } from "@/lib/types/admin";

import { ListToolbar } from "./ListToolbar";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Pagination } from "./ui/pagination";
import { StatusMessage, type Status } from "./ui/status-message";
import { useListParams } from "./useListParams";

type LeadsListProps = {
  leads: PaginatedResponse<Lead>;
  deleteLead: (id: string) => Promise<ActionResult<null>>;
};

export function LeadsList({ leads, deleteLead }: LeadsListProps) {
  const { t, format } = useI18n();
  const params = useListParams();
  const [status, setStatus] = useState<Status>(null);
  const [deleting, startTransition] = useTransition();
  const query = params.get("q");

  const handleDelete = (lead: Lead) => {
    if (!window.confirm(t("admin.leads.confirmDelete", { name: lead.name || lead.email || t("admin.leads.thisSender") }))) return;
    startTransition(async () => {
      const result = await deleteLead(lead.id);
      setStatus(
        result.success
          ? { type: "success", message: result.message ?? t("admin.leads.deleted") }
          : { type: "error", message: result.error },
      );
    });
  };

  return (
    <div className="space-y-6" aria-busy={params.pending}>
      <ListToolbar searchLabel={t("admin.leads.search")} query={query} onSearch={(q) => params.update({ q })} exportKind="leads" />
      <StatusMessage status={status} />
      {leads.items.length === 0 ? (
        <EmptyState title={query ? t("admin.leads.noMatch") : t("admin.leads.empty")}>
          {query ? null : t("admin.leads.emptyHint")}
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {leads.items.map((lead) => (
            <li key={lead.id}>
              <Card>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words font-semibold text-foreground">{lead.name || t("admin.leads.noName")}</h2>
                    <p className="text-sm text-muted-foreground">
                      {lead.email ? (
                        <a href={`mailto:${lead.email}`} className="break-all text-link underline underline-offset-2">
                          {lead.email}
                        </a>
                      ) : (
                        t("admin.leads.noEmail")
                      )}
                      {" · "}
                      <time dateTime={lead.createdAt}>{format.dateTime(lead.createdAt)}</time>
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0 text-destructive"
                    aria-label={t("admin.leads.delete", { name: lead.name || lead.email || t("admin.leads.thisSender") })}
                    disabled={deleting}
                    onClick={() => handleDelete(lead)}
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm text-foreground">{lead.message}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Pagination {...leads} itemLabel={t("admin.leads.items")} disabled={params.pending} onPageChange={(page) => params.update({ page })} />
    </div>
  );
}
