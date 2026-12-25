"use client";

import Link from "next/link";

import { useI18n } from "@/lib/i18n/client";
import type { Conversation, PaginatedResponse } from "@/lib/types/admin";

import { ListToolbar } from "./ListToolbar";
import { EmptyState } from "./ui/empty-state";
import { Pagination } from "./ui/pagination";
import { useListParams } from "./useListParams";

export function ConversationsList({ conversations }: { conversations: PaginatedResponse<Conversation> }) {
  const { t } = useI18n();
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
        <EmptyState title={query ? t("admin.chats.noMatch") : t("admin.chats.empty")}>{query ? null : t("admin.chats.emptyHint")}</EmptyState>
      ) : (
        <ul className="bg-ask px-5">
          {conversations.items.map((conversation) => (
            <ConversationLine key={conversation.id} conversation={conversation} />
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

/** A conversation is known by its first question, so it stands on the asker's colour. */
export function ConversationLine({ conversation }: { conversation: Conversation }) {
  const { t, format } = useI18n();
  return (
    <li className="border-t border-ask-rule">
      <Link
        href={`/admin/chats/${conversation.id}`}
        className="group grid gap-x-6 gap-y-1 py-3.5 -outline-offset-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline"
      >
        <span className="q-4 underline-offset-4 group-hover:underline group-hover:decoration-2">
          {conversation.title || t("admin.chats.untitled")}
        </span>
        <span className="text-small text-ask-ink-2">
          {t("admin.chats.questions", { count: conversation.messageCount })},{" "}
          <time dateTime={conversation.updatedAt}>{format.dateTime(conversation.updatedAt)}</time>
        </span>
      </Link>
    </li>
  );
}
