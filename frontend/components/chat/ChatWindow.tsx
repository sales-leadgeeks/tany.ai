"use client";

import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/admin/ui/button";
import { Notice as NoticeLine } from "@/components/admin/ui/status-message";
import { onAsk } from "@/lib/ask-event";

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
import { useI18n } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translator";
import { createMarker, type Line, lineAnchor, namedLines } from "@/lib/marks";
import { type Origin, originOf, travel } from "@/lib/motion";
import { hasVisitorToken } from "@/lib/visitor";

import { ChatInput } from "./ChatInput";
import { ChatSessionList } from "./ChatSessionList";
import { Answer, Question } from "./Turn";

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

function describeFailure(error: Error): MessageKey {
  if (error instanceof ChatError && error.status === 429) {
    return "chat.error.tooMany";
  }
  if (error instanceof ChatError && error.status === 503) {
    return "chat.error.busy";
  }
  if (error instanceof ChatError) {
    return "chat.error.failed";
  }
  return "chat.error.offline";
}

type ChatWindowProps = {
  intro: ChatIntro;
  /** What the page lists; an answer that names one of them gets it marked. */
  lines?: Line[];
  /** Who the visitor is talking to. */
  children?: ReactNode;
};

const NO_LINES: Line[] = [];

/** The asker's side of the page: who answers, the conversation, and the field to ask in. */
export function ChatWindow({ intro, lines = NO_LINES, children }: ChatWindowProps) {
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAnswering, setIsAnswering] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  /** The answer whose lines are marked on the page. None until the visitor asks or opens something. */
  const [currentId, setCurrentId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const following = useRef(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  // Aborts whatever the current conversation is waiting for.
  const requestRef = useRef<AbortController | null>(null);
  // The question that is about to be shown, and where the visitor saw it last.
  const travelling = useRef<{ id: string; from: Origin } | null>(null);
  const endTravel = useRef<() => void>(() => {});

  const mark = useMemo(() => createMarker(lines), [lines]);
  const current = messages.find(({ id }) => id === currentId);
  const named = useMemo(
    () => (current ? namedLines(current.content, mark).map(lineAnchor).join(" ") : ""),
    [current, mark],
  );

  // The lines are rendered on the server, so the chat marks them in the document.
  useEffect(() => {
    if (!named) return;
    const elements = named.split(" ").map((id) => document.getElementById(id));
    elements.forEach((element) => element?.setAttribute("data-marked", ""));
    return () => elements.forEach((element) => element?.removeAttribute("data-marked"));
  }, [named]);

  const beginRequest = () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    return controller.signal;
  };

  useEffect(
    () => () => {
      requestRef.current?.abort();
      endTravel.current();
    },
    [],
  );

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

  // Follows the answer while it grows, unless the visitor has scrolled away to read. On
  // wide screens the column scrolls, on phones the page does.
  useLayoutEffect(() => {
    const column = scrollRef.current;
    if (!column) return;
    if (following.current) {
      if (scrollsItself(column)) column.scrollTop = column.scrollHeight;
      else followOnPage(endRef.current, composerRef.current);
    }
    const next = travelling.current;
    const question = next && column.querySelector<HTMLElement>(`[data-question="${next.id}"]`);
    if (!question) return;
    travelling.current = null;
    endTravel.current();
    endTravel.current = travel(question, next.from);
  }, [messages, notice]);

  const refreshSessions = () => {
    listSessions().then(setSessions, () => {});
  };

  const send = async (question: string, from?: Origin, replacedIds: string[] = []) => {
    const signal = beginRequest();
    const asked = createMessage("user", question);
    const answer = createMessage("assistant", "", true);
    let content = "";
    const updateAnswer = (change: Partial<ChatMessage>) =>
      setMessages((current) => current.map((item) => (item.id === answer.id ? { ...item, ...change } : item)));

    following.current = true;
    travelling.current = from ? { id: asked.id, from } : null;
    setCurrentId(answer.id);
    setNotice(null);
    setIsAnswering(true);
    setAnnouncement(t("chat.typing"));
    setMessages((current) => [...current.filter((item) => !replacedIds.includes(item.id)), asked, answer]);

    await askAssistantStream(
      { question, chatId, locale },
      {
        onDelta: (text) => {
          content += text;
          updateAnswer({ content });
        },
        onComplete: (result) => {
          updateAnswer({ streaming: false });
          setAnnouncement(t("chat.answered", { answer: content }));
          setChatId(result.chatId);
          rememberSession(result.chatId);
          refreshSessions();
          if (result.fallback) {
            setNotice({
              tone: "warning",
              text: t("chat.error.fallback"),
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
            text: t(describeFailure(error)),
            retry: { question, messageIds: [asked.id, answer.id] },
          });
        },
      },
      signal,
    );
    if (!signal.aborted) setIsAnswering(false);
  };

  /** For buttons that disappear once pressed: keyboard focus moves to the conversation. */
  const sendFromButton = (question: string, from?: Origin, replacedIds?: string[]) => {
    scrollRef.current?.focus({ preventScroll: true });
    void send(question, from, replacedIds);
  };

  const askFromPage = useEffectEvent((question: string, from?: Origin) => {
    const column = scrollRef.current;
    const beside = column !== null && scrollsItself(column);
    // On a phone the conversation is somewhere else, so the page goes there instead.
    if (!beside) document.getElementById("chat")?.scrollIntoView();
    sendFromButton(question, beside ? from : undefined);
  });
  useEffect(() => onAsk(({ question, origin }) => askFromPage(question, origin)), []);

  const startNewChat = () => {
    beginRequest();
    setIsAnswering(false);
    setMessages([]);
    setChatId(null);
    setCurrentId(null);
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
      following.current = true;
      const restored = toChatMessages(history);
      setChatId(id);
      setMessages(restored);
      setCurrentId(restored.findLast(({ role }) => role === "assistant")?.id ?? null);
      rememberSession(id);
    } catch {
      if (!signal.aborted) setNotice({ tone: "error", text: t("chat.error.open") });
    }
  };

  const removeSession = async (session: ChatSession) => {
    if (!window.confirm(t("chat.confirmDelete", { title: session.title }))) return;
    try {
      await deleteSession(session.id);
      setSessions((current) => current.filter((item) => item.id !== session.id));
      if (session.id === chatId) startNewChat();
    } catch {
      drawerRef.current?.close();
      setNotice({ tone: "error", text: t("chat.error.delete") });
    }
  };

  const retry = notice?.retry;

  return (
    <section
      id="chat"
      aria-label={t("site.nav.chat")}
      className="flex min-h-[calc(100dvh-6rem)] scroll-mt-0 flex-col bg-ask px-5 pb-4 sm:px-8 lg:sticky lg:top-0 lg:h-dvh lg:min-h-0 lg:pb-5"
    >
      <dialog
        ref={drawerRef}
        aria-label={t("chat.history")}
        onClick={(event) => {
          // A click on the backdrop targets the dialog itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="drawer m-0 h-dvh max-h-none w-[22rem] max-w-[88vw] bg-sheet text-ink"
      >
        <div className="flex h-full flex-col gap-5 px-5 pt-3 pb-5">
          <div className="flex items-center justify-between">
            <p className="q-4">{t("chat.history")}</p>
            <Button variant="quiet" size="sm" onClick={() => drawerRef.current?.close()} aria-label={t("chat.closeHistory")} className="-mr-2">
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>
          <ChatSessionList sessions={sessions} activeSessionId={chatId} onSelect={openSession} onDelete={removeSession} />
        </div>
      </dialog>

      <div
        ref={scrollRef}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          following.current = scrollHeight - scrollTop - clientHeight < STICKY_DISTANCE;
        }}
        role="region"
        aria-label={t("chat.conversation")}
        tabIndex={0}
        className="-mx-5 flex flex-1 flex-col px-5 -outline-offset-2 sm:-mx-8 sm:px-8 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain"
      >
        {children}
        {messages.length === 0 ? (
          <div className="mt-auto pt-12">
            <p className="max-w-[27em] pb-4">{intro.greeting}</p>
            <ul>
              {intro.suggestions.map((suggestion) => (
                <li key={suggestion} className="border-t border-ask-rule">
                  <button
                    type="button"
                    onClick={(event) => sendFromButton(suggestion, originOf(event.currentTarget))}
                    className="q-4 min-h-12 w-full py-2.5 text-left hover:underline hover:decoration-2 hover:underline-offset-4"
                  >
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="pt-12">
            {messages.map((message) =>
              message.role === "user" ? (
                <Question key={message.id} message={message} />
              ) : (
                <Answer key={message.id} message={message} mark={mark} />
              ),
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div ref={composerRef} className="sticky bottom-0 z-20 -mx-5 space-y-2 bg-ask px-5 pt-3 pb-2 sm:-mx-8 sm:px-8 lg:static">
        <div role="alert">
          {notice ? (
            // Red on pink is too faint to read, so messages get the ground of the page.
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-control bg-sheet px-4 py-2">
              <NoticeLine tone={notice.tone === "error" ? "error" : "info"} className="bg-transparent px-0 py-1">
                {notice.text}
              </NoticeLine>
              {retry ? (
                <Button variant="secondary" size="sm" onClick={() => sendFromButton(retry.question, undefined, retry.messageIds)}>
                  {t("common.retry")}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        <ChatInput
          onSend={(question) => {
            const field = composerRef.current?.querySelector("textarea");
            return send(question, field ? originOf(field) : undefined);
          }}
          answering={isAnswering}
        />
        <div className="-ml-2.5 flex flex-wrap items-center">
          <Button variant="quiet" size="sm" className="hover:bg-ask-field" onClick={() => drawerRef.current?.showModal()}>
            {t("chat.historyShort")}
          </Button>
          {messages.length > 0 ? (
            <Button variant="quiet" size="sm" className="hover:bg-ask-field" onClick={startNewChat}>
              {t("chat.new")}
            </Button>
          ) : (
            <span className="hidden px-2.5 text-fine text-ask-ink-2 sm:block">{t("chat.input.hint")}</span>
          )}
        </div>
      </div>
      <p className="max-w-[62ch] text-fine text-ask-ink-2">{t("site.chat.notice")}</p>
    </section>
  );
}

function scrollsItself(column: HTMLElement): boolean {
  return getComputedStyle(column).overflowY === "auto";
}

/** Keeps the end of the conversation above the field, which sticks to the bottom of a phone. */
function followOnPage(end: HTMLElement | null, composer: HTMLElement | null) {
  if (!end || !composer) return;
  const hidden = end.getBoundingClientRect().bottom - (window.innerHeight - composer.offsetHeight);
  // Further away means that the visitor has scrolled up, or on to the price list.
  if (hidden > 0 && hidden < 2 * STICKY_DISTANCE) window.scrollBy({ top: hidden, behavior: "instant" });
}
