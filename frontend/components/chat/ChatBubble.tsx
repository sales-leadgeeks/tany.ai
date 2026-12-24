"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { clsx } from "clsx";

import type { ChatMessage } from "@/lib/chat";
import { formatTime } from "@/lib/format";

import { Markdown } from "./Markdown";

export function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  const isWaiting = Boolean(message.streaming) && message.content === "";
  const canCopy = !isUser && !message.streaming && message.content !== "";

  return (
    <div className={clsx("chat-message flex w-full flex-col gap-1", isUser ? "items-end" : "items-start")}>
      <span className="text-xs text-muted-foreground">
        {isUser ? "Anda" : "Asisten"} · {formatTime(message.createdAt)}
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
  return (
    <span className="flex h-5 items-center gap-1.5">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
      <span className="sr-only">Asisten sedang mengetik…</span>
    </span>
  );
}

function CopyButton({ text }: { text: string }) {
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
      <span aria-live="polite">{{ idle: "Salin", copied: "Tersalin", failed: "Gagal menyalin" }[state]}</span>
      <span className="sr-only">jawaban</span>
    </button>
  );
}
