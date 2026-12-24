"use client";

import Link from "next/link";

import { useI18n } from "@/lib/i18n/client";
import type { Conversation, PaginatedResponse } from "@/lib/types/admin";

import { ListToolbar } from "./ListToolbar";
import { EmptyState } from "./ui/empty-state";
import { Pagination } from "./ui/pagination";
import { useListParams } from "./useListParams";

export function ConversationsList({ conversations }: { conversations: PaginatedResponse<Conversation> }) {
  const { t, format } = useI18n();
  const params = useListParams();
  const query = params.get("q");

  return (
    <div className="space-y-6" aria-busy={params.pending}>
      <ListToolbar
        searchLabel={t("admin.chats.search")}
        query={query}
        onSearch={(q) => params.update({ q })}
        exportKind="chats"
      />
      {conversations.items.length === 0 ? (
        <EmptyState title={query ? t("admin.chats.noMatch") : t("admin.chats.empty")} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {conversations.items.map((conversation) => (
            <li key={conversation.id}>
              <Link
                href={`/admin/chats/${conversation.id}`}
                className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <span className="min-w-0 break-words font-medium text-foreground">
                  {conversation.title || t("admin.chats.untitled")}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t("admin.chats.questions", { count: conversation.messageCount })} ·{" "}
                  <time dateTime={conversation.updatedAt}>{format.dateTime(conversation.updatedAt)}</time>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        {...conversations}
        itemLabel={t("admin.chats.items")}
        disabled={params.pending}
        onPageChange={(page) => params.update({ page })}
      />
    </div>
  );
}
