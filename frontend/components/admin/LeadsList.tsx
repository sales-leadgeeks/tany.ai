"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import { useListFocus } from "@/lib/use-list-focus";
import { useListMotion } from "@/lib/use-list-motion";
import type { Lead, PaginatedResponse } from "@/lib/types/admin";

import { ListToolbar } from "./ListToolbar";
import { Button } from "./ui/button";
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
  const ids = leads.items.map(({ id }) => id);
  const { listRef } = useListMotion<HTMLUListElement>(ids);
  useListFocus(listRef, ids);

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
        <ul ref={listRef} className="relative">
          {leads.items.map((lead) => (
            <li
              key={lead.id}
              data-line={lead.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 border-t border-rule py-5 lg:grid-cols-[16rem_minmax(0,1fr)_auto] lg:gap-x-10"
            >
              <div className="min-w-0">
                <h2 className="font-semibold break-words">{lead.name || t("admin.leads.noName")}</h2>
                <p className="text-small break-all">
                  {lead.email ? (
                    <a href={`mailto:${lead.email}`} className="underline decoration-control underline-offset-4 hover:decoration-ink">
                      {lead.email}
                    </a>
                  ) : (
                    t("admin.leads.noEmail")
                  )}
                </p>
                <time dateTime={lead.createdAt} className="text-fine text-ink-2">
                  {format.dateTime(lead.createdAt)}
                </time>
              </div>
              <p className="col-span-2 max-w-[62ch] break-words whitespace-pre-wrap lg:col-span-1 lg:col-start-2 lg:row-start-1">{lead.message}</p>
              <Button
                variant="quiet"
                size="sm"
                className="col-start-2 row-start-1 -mr-2.5 text-ink-2 hover:text-danger lg:col-start-3"
                aria-label={t("admin.leads.delete", { name: lead.name || lead.email || t("admin.leads.thisSender") })}
                // Not disabled, or it would lose the focus.
                aria-disabled={deleting || undefined}
                onClick={() => !deleting && handleDelete(lead)}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Pagination {...leads} itemLabel={t("admin.leads.items")} disabled={params.pending} onPageChange={(page) => params.update({ page })} />
    </div>
  );
}
