"use client";

import { useEffect, useRef, useState } from "react";
import { History, X } from "lucide-react";
import { clsx } from "clsx";

import {
  askAssistantStream,
  ChatError,
  type ChatMessage,
  type ChatSession,
  createMessage,
  deleteSession,
  getSessionMessages,
  listSessions,
  toChatMessages,
} from "@/lib/chat";
import type { ChatIntro } from "@/lib/chat-intro";
import { hasVisitorToken } from "@/lib/visitor";
import { STATUS_TONES } from "@/components/admin/ui/status-message";

import { ChatBubble } from "./ChatBubble";
import { ChatInput } from "./ChatInput";
import { ChatSessionList } from "./ChatSessionList";

const LAST_SESSION_KEY = "tany_last_session";
/** Distance from the bottom, in pixels, that still counts as reading the latest message. */
const STICKY_DISTANCE = 80;

type Notice = {
  tone: "error" | "warning";
  text: string;
  /** Question to send again, and the messages the new attempt replaces. */
  retry?: { question: string; messageIds: string[] };
};

function rememberSession(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_SESSION_KEY, id);
    else localStorage.removeItem(LAST_SESSION_KEY);
  } catch {
    // Storage is blocked: the conversation is not restored after a reload.
  }
}

function lastSession(): string | null {
  try {
    return localStorage.getItem(LAST_SESSION_KEY);
  } catch {
    return null;
  }
}

function describeFailure(error: Error): string {
  if (error instanceof ChatError && error.status === 429) {
    return "Terlalu banyak pertanyaan dalam waktu singkat. Tunggu sebentar, lalu coba lagi.";
  }
  if (error instanceof ChatError && error.status === 503) {
    return "Asisten sedang melayani banyak pertanyaan. Coba lagi sebentar lagi.";
  }
  if (error instanceof ChatError) {
    return "Maaf, terjadi kendala saat memproses pertanyaan Anda.";
  }
  return "Koneksi terputus sebelum jawaban selesai.";
}

export function ChatWindow({ intro }: { intro: ChatIntro }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAnswering, setIsAnswering] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [sessions, setSessions] = useState<ChatSession[]>([]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const drawerRef = useRef<HTMLDialogElement>(null);
  // Aborts whatever the current conversation is waiting for.
  const requestRef = useRef<AbortController | null>(null);

  const beginRequest = () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    return controller.signal;
  };

  useEffect(() => () => requestRef.current?.abort(), []);

  // Only a returning visitor has something to restore.
  useEffect(() => {
    if (!hasVisitorToken()) return;
    let active = true;
    listSessions()
      .then((list) => active && setSessions(list))
      .catch(() => {});

    const id = lastSession();
    if (id) {
      getSessionMessages(id)
        .then((history) => {
          // Skip when the visitor has already started or opened a conversation.
          if (!active || requestRef.current) return;
          setChatId(id);
          setMessages(toChatMessages(history));
        })
        .catch(() => active && rememberSession(null));
    }
    return () => {
      active = false;
    };
  }, []);

  // Follow the answer while it grows, unless the visitor scrolled up to read.
  useEffect(() => {
    const element = scrollRef.current;
    if (element && stickToBottomRef.current) element.scrollTop = element.scrollHeight;
  }, [messages, notice]);

  const refreshSessions = () => {
    listSessions().then(setSessions, () => {});
  };

  const send = async (question: string, replacedIds: string[] = []) => {
    const signal = beginRequest();
    const asked = createMessage("user", question);
    const answer = createMessage("assistant", "", true);
    let content = "";
    const updateAnswer = (change: Partial<ChatMessage>) =>
      setMessages((current) => current.map((item) => (item.id === answer.id ? { ...item, ...change } : item)));

    stickToBottomRef.current = true;
    setNotice(null);
    setIsAnswering(true);
    setAnnouncement("Asisten sedang mengetik…");
    setMessages((current) => [...current.filter((item) => !replacedIds.includes(item.id)), asked, answer]);

    await askAssistantStream(
      question,
      chatId,
      {
        onDelta: (text) => {
          content += text;
          updateAnswer({ content });
        },
        onComplete: (result) => {
          updateAnswer({ streaming: false });
          setAnnouncement(`Jawaban asisten: ${content}`);
          setChatId(result.chatId);
          rememberSession(result.chatId);
          refreshSessions();
          if (result.fallback) {
            setNotice({
              tone: "warning",
              text: "Layanan AI sedang terganggu, jadi jawaban ini mungkin tidak lengkap.",
              retry: { question, messageIds: [asked.id, answer.id] },
            });
          }
        },
        onError: (error) => {
          if (content) updateAnswer({ streaming: false });
          else setMessages((current) => current.filter((item) => item.id !== answer.id));
          setAnnouncement("");
          setNotice({
            tone: "error",
            text: describeFailure(error),
            retry: { question, messageIds: [asked.id, answer.id] },
          });
        },
      },
      signal,
    );
    if (!signal.aborted) setIsAnswering(false);
  };

  /** For buttons that disappear once pressed: keyboard focus moves to the conversation. */
  const sendFromButton = (question: string, replacedIds?: string[]) => {
    scrollRef.current?.focus({ preventScroll: true });
    void send(question, replacedIds);
  };

  const startNewChat = () => {
    beginRequest();
    setIsAnswering(false);
    setMessages([]);
    setChatId(null);
    setNotice(null);
    setAnnouncement("");
    rememberSession(null);
    drawerRef.current?.close();
  };

  const openSession = async (id: string) => {
    const signal = beginRequest();
    drawerRef.current?.close();
    setIsAnswering(false);
    setNotice(null);
    try {
      const history = await getSessionMessages(id);
      if (signal.aborted) return;
      stickToBottomRef.current = true;
      setChatId(id);
      setMessages(toChatMessages(history));
      rememberSession(id);
    } catch {
      if (!signal.aborted) setNotice({ tone: "error", text: "Percakapan itu tidak dapat dibuka. Coba lagi nanti." });
    }
  };

  const removeSession = async (session: ChatSession) => {
    if (!window.confirm(`Hapus percakapan "${session.title}" beserta semua pesannya?`)) return;
    try {
      await deleteSession(session.id);
      setSessions((current) => current.filter((item) => item.id !== session.id));
      if (session.id === chatId) startNewChat();
    } catch {
      drawerRef.current?.close();
      setNotice({ tone: "error", text: "Percakapan gagal dihapus. Coba lagi nanti." });
    }
  };

  const retry = notice?.retry;
  const sessionList = (
    <ChatSessionList
      sessions={sessions}
      activeSessionId={chatId}
      onSelect={openSession}
      onNewChat={startNewChat}
      onDelete={removeSession}
    />
  );

  return (
    <div className="flex h-full w-full min-w-0 gap-6">
      <aside aria-label="Riwayat percakapan" className="hidden w-64 shrink-0 flex-col gap-3 md:flex">
        {sessionList}
      </aside>

      <dialog
        ref={drawerRef}
        aria-label="Riwayat percakapan"
        onClick={(event) => {
          // A click on the backdrop targets the dialog itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-0 h-dvh max-h-none w-[300px] max-w-[85vw] border-r border-border bg-card text-foreground backdrop:bg-black/60 md:hidden"
      >
        <div className="flex h-full flex-col gap-3 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Riwayat percakapan</p>
            <button
              type="button"
              onClick={() => drawerRef.current?.close()}
              aria-label="Tutup riwayat"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          {sessionList}
        </div>
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <button
          type="button"
          onClick={() => drawerRef.current?.showModal()}
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl border border-border px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
        >
          <History className="h-4 w-4" aria-hidden="true" />
          Riwayat
        </button>

        <div
          ref={scrollRef}
          onScroll={(event) => {
            const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
            stickToBottomRef.current = scrollHeight - scrollTop - clientHeight < STICKY_DISTANCE;
          }}
          role="region"
          aria-label="Isi percakapan"
          tabIndex={0}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-border bg-background/60 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
        >
          <p className="rounded-3xl border border-border bg-card p-4 text-sm leading-relaxed">{intro.greeting}</p>
          {messages.length === 0 ? (
            <div className="flex flex-wrap gap-2">
              {intro.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => sendFromButton(suggestion)}
                  className="min-h-9 rounded-2xl border border-border bg-card px-3.5 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}
          {messages.map((message) => (
            <ChatBubble key={message.id} message={message} />
          ))}
        </div>

        <p role="status" className="sr-only">
          {announcement}
        </p>
        <div role="alert">
          {notice ? (
            <div
              className={clsx(
                "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-sm",
                STATUS_TONES[notice.tone],
              )}
            >
              <span>{notice.text}</span>
              {retry ? (
                <button
                  type="button"
                  onClick={() => sendFromButton(retry.question, retry.messageIds)}
                  className="min-h-9 rounded-lg border border-current px-3 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
                >
                  Coba lagi
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <ChatInput onSend={send} answering={isAnswering} />
      </div>
    </div>
  );
}
