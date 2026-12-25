"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { clsx } from "clsx";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import { homePath } from "@/lib/i18n/config";
import type { Conversation, PaginatedResponse } from "@/lib/types/admin";
import { useListFocus } from "@/lib/use-list-focus";
import { useListMotion } from "@/lib/use-list-motion";
import { useSelection } from "@/lib/use-selection";

import { BulkAction, BulkToolbar } from "./BulkToolbar";
import { ListToolbar } from "./ListToolbar";
import { Button, ButtonLink } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { EmptyState } from "./ui/empty-state";
import { Morph } from "./ui/morph";
import { Pagination } from "./ui/pagination";
import { useDeletion } from "./useDeletion";
import { useListParams } from "./useListParams";

type ConversationsListProps = {
  conversations: PaginatedResponse<Conversation>;
  deleteConversation: (id: string) => Promise<ActionResult<null>>;
};

export function ConversationsList({ conversations, deleteConversation }: ConversationsListProps) {
  const { t, locale } = useI18n();
  const params = useListParams();
  const query = params.get("q");
  const ids = conversations.items.map(({ id }) => id);
  const { listRef } = useListMotion<HTMLUListElement>(ids);
  useListFocus(listRef, ids);
  const selection = useSelection(ids);
  const [clears, setClears] = useState(0);
  const nameOf = ({ title }: Conversation) => title || t("admin.chats.untitled");
  const deletion = useDeletion<Conversation>({
    items: t("admin.chats.items"),
    nameOf,
    question: () => t("admin.chats.confirmDelete"),
    remove: ({ id }) => deleteConversation(id),
  });

  return (
    <div className="space-y-6" aria-busy={params.pending}>
      {deletion.dialog}
      <BulkToolbar
        selection={selection}
        actions={
          <BulkAction label={t("admin.bulk.delete")} busy={deletion.busy} onClick={() => void deletion.ask(conversations.items.filter(({ id }) => selection.has(id)))}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </BulkAction>
        }
      >
        <ListToolbar key={clears} searchLabel={t("admin.chats.search")} query={query} onSearch={(q) => params.update({ q })} exportKind="chats" />
      </BulkToolbar>
      {conversations.items.length === 0 ? (
        query ? (
          <EmptyState
            title={t("admin.chats.noMatch")}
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
            title={t("admin.chats.empty")}
            action={
              <ButtonLink href={homePath(locale)} variant="secondary">
                {t("admin.chats.tryIt")}
              </ButtonLink>
            }
          >
            {t("admin.chats.emptyHint")}
          </EmptyState>
        )
      ) : (
        <ul ref={listRef} className="relative bg-ask px-5">
          {conversations.items.map((conversation) => (
            <ConversationLine
              key={conversation.id}
              conversation={conversation}
              control={
                <Checkbox
                  label={t("admin.bulk.select", { name: nameOf(conversation) })}
                  checked={selection.has(conversation.id)}
                  onChange={() => selection.toggle(conversation.id)}
                  className="mt-1 -ml-2.5 md:mt-3 md:-ml-1.5"
                />
              }
            />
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

type ConversationLineProps = { conversation: Conversation; /** Stands before the line. */ control?: ReactNode };

/** A conversation is known by its first question, so it stands on the asker's colour. */
export function ConversationLine({ conversation, control }: ConversationLineProps) {
  const { t, format } = useI18n();
  return (
    <li data-line={conversation.id} className={clsx("border-t border-ask-rule", control && "flex items-start gap-1")}>
      {control}
      <Link
        href={`/admin/chats/${conversation.id}`}
        className="group grid flex-1 gap-x-6 gap-y-1 py-3.5 -outline-offset-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline"
      >
        <span className="q-4 underline-offset-4 group-hover:underline group-hover:decoration-2">
          <Morph name={`chat-${conversation.id}`} grows={false}>
            <span className="inline-block">{conversation.title || t("admin.chats.untitled")}</span>
          </Morph>
        </span>
        <span className="text-small text-ask-ink-2">
          {t("admin.chats.questions", { count: conversation.messageCount })},{" "}
          <time dateTime={conversation.updatedAt}>{format.dateTime(conversation.updatedAt)}</time>
        </span>
      </Link>
    </li>
  );
}
