"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import { Check, Copy } from "lucide-react";

import type { ChatMessage } from "@/lib/chat";
import { useI18n } from "@/lib/i18n/client";
import { lineAnchor, namedLines, type Marker } from "@/lib/marks";

import { Markdown, settleMarkdown } from "./Markdown";

/** What the visitor asked, set like the questions of the page. */
export function Question({ message }: { message: ChatMessage }) {
  const { t } = useI18n();
  return (
    <div className="border-t border-ask-rule pt-4">
      <span className="sr-only">{t("chat.you")}: </span>
      <p data-question={message.id} className="q-3 whitespace-pre-wrap">
        {message.content}
      </p>
    </div>
  );
}

type AnswerProps = {
  message: ChatMessage;
  mark: Marker;
  /** A link to a line of the page was followed, so this answer is the one to mark. */
  onLineChosen: () => void;
};

/** The answer below it. Names of lines on the page are marked and lead to them. */
export function Answer({ message, mark, onLineChosen }: AnswerProps) {
  const { t, format } = useI18n();
  // An answer that was already complete when it appeared is a restored one: its marks
  // are simply there. In one that arrives, each is drawn when its name is complete.
  const [arrives] = useState(Boolean(message.streaming));
  const isDone = !message.streaming && !message.stopped;
  const named = useMemo(() => (isDone ? namedLines(message.content, mark) : []), [isDone, message.content, mark]);

  return (
    <div
      className="space-y-2 pt-1 pb-6"
      onClick={(event) => {
        if ((event.target as Element).closest('a[href^="#"]')) onLineChosen();
      }}
    >
      <div className={clsx("max-w-[62ch]", message.streaming && "arriving")}>
        {message.content ? (
          <Markdown text={isDone ? message.content : settleMarkdown(message.content)} mark={mark} drawn={arrives} />
        ) : null}
        {message.streaming && !message.content ? <p className="text-ask-ink-2">{t("chat.typing")}</p> : null}
      </div>
      {message.stopped ? <p className="text-fine text-ask-ink-2">{t("chat.stopped")}</p> : null}
      {isDone ? (
        <div className="flex flex-wrap items-center gap-x-4 text-fine text-ask-ink-2">
          <span>
            {t("chat.assistant")}, {format.time(message.createdAt)}
          </span>
          <CopyButton text={message.content} />
          {named.length > 0 ? (
            <a
              href={`#${lineAnchor(named[0])}`}
              className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-ask-rule underline-offset-4 hover:decoration-ink md:min-h-8"
            >
              {t("chat.marked", { count: named.length })}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const COPY_LABELS = { idle: "chat.copy", copied: "chat.copied", failed: "chat.copyFailed" } as const;

function CopyButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // The browser refuses without HTTPS or permission.
      setState("failed");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };

  const Icon = state === "copied" ? Check : Copy;
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink active:translate-y-px md:min-h-8"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span aria-live="polite">{t(COPY_LABELS[state])}</span>
      <span className="sr-only">{t("chat.copyWhat")}</span>
    </button>
  );
}
