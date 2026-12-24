"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { clsx } from "clsx";

import type { ChatMessage } from "@/lib/chat";
import { useI18n } from "@/lib/i18n/client";

import { Markdown } from "./Markdown";

export function ChatBubble({ message }: { message: ChatMessage }) {
  const { t, format } = useI18n();
  const isUser = message.role === "user";
  const isWaiting = Boolean(message.streaming) && message.content === "";
  const canCopy = !isUser && !message.streaming && message.content !== "";

  return (
    <div className={clsx("chat-message flex w-full flex-col gap-1", isUser ? "items-end" : "items-start")}>
      <span className="text-xs text-muted-foreground">
        {t(isUser ? "chat.you" : "chat.assistant")} · {format.time(message.createdAt)}
      </span>
      <div
        className={clsx(
          "max-w-[90%] rounded-3xl px-4 py-3 text-sm leading-relaxed sm:max-w-xl",
          isUser ? "whitespace-pre-wrap break-words bg-primary text-white" : "bg-muted text-foreground",
        )}
      >
        {isUser ? message.content : isWaiting ? <TypingDots /> : <Markdown text={message.content} />}
        {message.streaming && !isWaiting ? (
          <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-current align-text-bottom motion-reduce:animate-none" />
        ) : null}
      </div>
      {canCopy ? <CopyButton text={message.content} /> : null}
    </div>
  );
}

function TypingDots() {
  const { t } = useI18n();
  return (
    <span className="flex h-5 items-center gap-1.5">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
      <span className="sr-only">{t("chat.typing")}</span>
    </span>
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
      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span aria-live="polite">{t(COPY_LABELS[state])}</span>
      <span className="sr-only">{t("chat.copyWhat")}</span>
    </button>
  );
}
