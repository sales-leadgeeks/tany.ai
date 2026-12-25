"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { clsx } from "clsx";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import { homePath } from "@/lib/i18n/config";
import { useListFocus } from "@/lib/use-list-focus";
import { useListMotion } from "@/lib/use-list-motion";
import { useSelection } from "@/lib/use-selection";
import type { Lead, PaginatedResponse } from "@/lib/types/admin";

import { BulkAction, BulkToolbar } from "./BulkToolbar";
import { ListToolbar } from "./ListToolbar";
import { Button, ButtonLink } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { EmptyState } from "./ui/empty-state";
import { Pagination } from "./ui/pagination";
import { Lottie } from "../ui/Lottie";
import { useDeletion } from "./useDeletion";
import { useListParams } from "./useListParams";

const sleepingEnvelope = () => import("@/assets/lottie/sleeping-envelope.json");

type LeadsListProps = {
  leads: PaginatedResponse<Lead>;
  deleteLead: (id: string) => Promise<ActionResult<null>>;
};

export function LeadsList({ leads, deleteLead }: LeadsListProps) {
  const { t, format, locale } = useI18n();
  const params = useListParams();
  const query = params.get("q");
  const ids = leads.items.map(({ id }) => id);
  const { listRef } = useListMotion<HTMLUListElement>(ids);
  useListFocus(listRef, ids);
  const selection = useSelection(ids);
  const [clears, setClears] = useState(0);

  const nameOf = (lead: Lead) => lead.name || lead.email || t("admin.leads.thisSender");
  const deletion = useDeletion<Lead>({
    items: t("admin.leads.items"),
    nameOf,
    question: (name) => t("admin.leads.confirmDelete", { name }),
    remove: (lead) => deleteLead(lead.id),
  });

  return (
    <div className="space-y-6" aria-busy={params.pending}>
      {deletion.dialog}
      <BulkToolbar
        selection={selection}
        actions={
          <BulkAction label={t("admin.bulk.delete")} busy={deletion.busy} onClick={() => void deletion.ask(leads.items.filter(({ id }) => selection.has(id)))}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </BulkAction>
        }
      >
        <ListToolbar key={clears} searchLabel={t("admin.leads.search")} query={query} onSearch={(q) => params.update({ q })} exportKind="leads" />
      </BulkToolbar>
      {leads.items.length === 0 ? (
        query ? (
          <EmptyState
            title={t("admin.leads.noMatch")}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setClears(clears + 1);
                  params.update({ q: "" });
                }}
              >
                {t("admin.showAll")}
              </Button>
            }
          >
            {t("admin.noMatchHint")}
          </EmptyState>
        ) : (
          <EmptyState
            title={t("admin.leads.empty")}
            art={<Lottie source={sleepingEnvelope} />}
            action={
              <ButtonLink href={`${homePath(locale)}#contact`} variant="secondary">
                {t("admin.leads.openForm")}
              </ButtonLink>
            }
          >
            {t("admin.leads.emptyHint")}
          </EmptyState>
        )
      ) : (
        <ul ref={listRef} className="relative">
          {leads.items.map((lead) => (
            <li
              key={lead.id}
              data-line={lead.id}
              className={clsx(
                "grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 gap-y-3 border-t border-rule bg-sheet py-5 pr-2 lg:grid-cols-[auto_15rem_minmax(0,1fr)_auto] lg:gap-x-4",
                selection.has(lead.id) && "bg-shade",
              )}
            >
              <Checkbox
                label={t("admin.bulk.select", { name: nameOf(lead) })}
                checked={selection.has(lead.id)}
                onChange={() => selection.toggle(lead.id)}
                className="-mt-2 -ml-1.5 md:-mt-1"
              />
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
              <p className="col-span-2 col-start-2 max-w-[62ch] break-words whitespace-pre-wrap lg:col-span-1 lg:col-start-3 lg:row-start-1">{lead.message}</p>
              <Button
                variant="quiet"
                size="sm"
                className="col-start-3 row-start-1 text-ink-2 hover:text-danger lg:col-start-4"
                aria-label={t("admin.leads.delete", { name: nameOf(lead) })}
                // Not disabled, or it would lose the focus.
                aria-disabled={deletion.busy || undefined}
                onClick={() => !deletion.busy && void deletion.ask([lead])}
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
