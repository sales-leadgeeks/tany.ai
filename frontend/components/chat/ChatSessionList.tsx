"use client";

import { Trash2 } from "lucide-react";

import { Button } from "@/components/admin/ui/button";
import type { ChatSession } from "@/lib/chat";
import { useI18n } from "@/lib/i18n/client";
import { useListFocus } from "@/lib/use-list-focus";
import { useListMotion } from "@/lib/use-list-motion";

type ChatSessionListProps = {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelect: (sessionId: string) => void;
  onDelete: (session: ChatSession) => void;
  /** Leads from the empty list to the question field. */
  onStart: () => void;
};

/** The visitor's own earlier questions. */
export function ChatSessionList({ sessions, activeSessionId, onSelect, onDelete, onStart }: ChatSessionListProps) {
  const { t, format } = useI18n();
  const ids = sessions.map(({ id }) => id);
  const { listRef } = useListMotion<HTMLUListElement>(ids);
  useListFocus(listRef, ids);
  if (sessions.length === 0) {
    return (
      <div className="space-y-2">
        <p className="q-4">{t("chat.noHistory")}</p>
        <p className="text-small text-ink-2">{t("chat.noHistoryHint")}</p>
        <Button variant="secondary" className="mt-3" onClick={onStart}>
          {t("chat.startAsking")}
        </Button>
      </div>
    );
  }
  return (
    <ul ref={listRef} className="relative -mx-5 min-h-0 flex-1 overflow-y-auto px-5">
      {sessions.map((session) => {
        const isActive = session.id === activeSessionId;
        const title = session.title || t("chat.untitled");
        return (
          <li key={session.id} data-line={session.id} className="relative flex items-start border-t border-rule">
            {isActive ? <span aria-hidden="true" className="absolute inset-y-3 -left-5 w-1 bg-ink" /> : null}
            <button
              type="button"
              onClick={() => onSelect(session.id)}
              aria-current={isActive ? "true" : undefined}
              className="min-w-0 flex-1 py-3 text-left -outline-offset-2 hover:underline hover:underline-offset-4"
            >
              <span className="line-clamp-2 block font-semibold break-words">{title}</span>
              <span className="block text-fine text-ink-2">{isActive ? t("chat.open") : format.relativeTime(session.updatedAt)}</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(session)}
              aria-label={t("chat.delete", { title })}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-2 -outline-offset-2 hover:text-danger"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
