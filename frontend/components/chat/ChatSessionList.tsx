"use client";

import { MessageSquare, Plus, Trash2 } from "lucide-react";
import { clsx } from "clsx";

import type { ChatSession } from "@/lib/chat";
import { useI18n } from "@/lib/i18n/client";

type ChatSessionListProps = {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelect: (sessionId: string) => void;
  onNewChat: () => void;
  onDelete: (session: ChatSession) => void;
};

export function ChatSessionList({ sessions, activeSessionId, onSelect, onNewChat, onDelete }: ChatSessionListProps) {
  const { t, format } = useI18n();
  return (
    <>
      <button
        type="button"
        onClick={onNewChat}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("chat.new")}
      </button>
      {sessions.length === 0 ? (
        <p className="px-2 py-4 text-sm text-muted-foreground">{t("chat.noHistory")}</p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            const title = session.title || t("chat.untitled");
            return (
              <li
                key={session.id}
                className={clsx(
                  "flex items-center rounded-xl transition-colors",
                  isActive ? "bg-muted" : "hover:bg-muted/60",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(session.id)}
                  aria-current={isActive ? "true" : undefined}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{title}</span>
                    <span className="block text-xs text-muted-foreground">{format.relativeTime(session.updatedAt)}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(session)}
                  aria-label={t("chat.delete", { title })}
                  className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
