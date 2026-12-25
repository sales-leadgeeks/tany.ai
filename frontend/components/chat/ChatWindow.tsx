"use client";

import { type PointerEvent, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import { CalendarDays, FolderOpen, Tag, X } from "lucide-react";

import { Button } from "@/components/admin/ui/button";
import { useConfirm } from "@/components/admin/ui/confirm";
import { Notice as NoticeLine } from "@/components/admin/ui/status-message";
import { onAsk } from "@/lib/ask-event";

import {
  askAssistantStream,
  ChatError,
  type ChatMessage,
  type ChatSession,
  type ChatSessionMessage,
  createMessage,
  deleteSession,
  getSessionMessages,
  listSessions,
  toChatMessages,
} from "@/lib/chat";
import type { ChatIntro } from "@/lib/chat-intro";
import { useI18n } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";
import type { MessageKey } from "@/lib/i18n/translator";
import { createMarker, createPageMarks, type Line, lineAnchor, namedLines } from "@/lib/marks";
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
  /** What lies over the corner of the card. */
  object?: ReactNode;
  /** Who the visitor is talking to. */
  children?: ReactNode;
};

const NO_LINES: Line[] = [];

const TOPICS = {
  price: { icon: Tag, colors: "" },
  time: { icon: CalendarDays, colors: "[--a:var(--c2)] [--b:var(--c3)]" },
  projects: { icon: FolderOpen, colors: "[--a:var(--c3)] [--b:var(--c1)]" },
} as const;

/** The light inside the card follows the pointer. */
function moveLight({ currentTarget, clientX, clientY }: PointerEvent<HTMLElement>) {
  const { left, top } = currentTarget.getBoundingClientRect();
  currentTarget.style.setProperty("--mx", `${Math.round(clientX - left)}px`);
  currentTarget.style.setProperty("--my", `${Math.round(clientY - top)}px`);
}

/** The asker's side of the page: who answers, the conversation, and the field to ask in. */
export function ChatWindow({ intro, lines = NO_LINES, object, children }: ChatWindowProps) {
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAnswering, setIsAnswering] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  /** The answer whose lines are marked on the page: the last one, or the one that was clicked. */
  const [currentId, setCurrentId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const following = useRef(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  // Aborts whatever the current conversation is waiting for.
  const requestRef = useRef<AbortController | null>(null);
  // The question that is about to be shown, and where the visitor saw it last.
  const askedRef = useRef<{ id: string; from?: Origin } | null>(null);
  const isTravelling = useRef(false);
  const endTravel = useRef<() => void>(() => {});
  const pageMarks = useRef<ReturnType<typeof createPageMarks>>(null);

  const mark = useMemo(() => createMarker(lines), [lines]);
  const current = messages.find(({ id }) => id === currentId);
  const named = useMemo(
    () => (current ? namedLines(current.content, mark).map(lineAnchor).join(" ") : ""),
    [current, mark],
  );

  // The lines are rendered on the server, so the chat marks them in the document.
  useEffect(() => {
    const marks = createPageMarks();
    pageMarks.current = marks;
    return marks.clear;
  }, []);
  useEffect(() => pageMarks.current?.show(named ? named.split(" ") : []), [named]);

  const beginRequest = () => {
    requestRef.current?.abort();
    // An answer that was still arriving ends here.
    setMessages((current) => (current.some(({ streaming }) => streaming) ? current.map((item) => (item.streaming ? { ...item, streaming: false, stopped: true } : item)) : current));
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

  /** Shows a stored conversation, with the lines that its last answer names. */
  const show = (id: string, history: ChatSessionMessage[]) => {
    const stored = toChatMessages(history);
    setChatId(id);
    setMessages(stored);
    setCurrentId(stored.findLast(({ role }) => role === "assistant")?.id ?? null);
  };

  // Only a returning visitor has something to restore.
  const restore = useEffectEvent((id: string, history: ChatSessionMessage[]) => show(id, history));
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
          restore(id, history);
        })
        .catch(() => active && rememberSession(null));
    }
    return () => {
      active = false;
    };
  }, []);

  // Shows a new question, then follows the answer while it grows, unless the visitor has
  // scrolled away to read.
  useLayoutEffect(() => {
    const column = scrollRef.current;
    if (!column) return;
    const follow = () => following.current && followAnswer(column, endRef.current, composerRef.current);
    const asked = askedRef.current;
    const question = asked && column.querySelector<HTMLElement>(`[data-question="${asked.id}"]`);
    if (!question) {
      // Scrolling would move the place that a question is still on its way to.
      if (!isTravelling.current) follow();
      return;
    }
    askedRef.current = null;
    if (scrollsItself(column)) follow();
    else bringIntoReading(question);
    endTravel.current();
    if (!asked.from) return;
    isTravelling.current = true;
    endTravel.current = travel(question, asked.from, () => {
      isTravelling.current = false;
      follow();
    });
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
    askedRef.current = { id: asked.id, from };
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
          if (content) updateAnswer({ streaming: false, stopped: true });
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

  const askFromPage = useEffectEvent(sendFromButton);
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
      show(id, history);
      rememberSession(id);
    } catch {
      if (!signal.aborted) setNotice({ tone: "error", text: t("chat.error.open") });
    }
  };

  const removeSession = async (session: ChatSession) => {
    const yes = await confirm({ title: t("chat.confirmDelete", { title: session.title }), description: t("common.cannotUndo"), action: t("common.delete"), danger: true });
    if (!yes) return;
    try {
      await deleteSession(session.id);
      setSessions((current) => current.filter((item) => item.id !== session.id));
      if (session.id === chatId) startNewChat();
    } catch {
      drawerRef.current?.close();
      setNotice({ tone: "error", text: t("chat.error.delete") });
    }
  };

  const { confirm, dialog } = useConfirm({ raised: true });
  const retry = notice?.retry;
  const isEmpty = messages.length === 0;

  return (
    <section
      id="chat"
      aria-label={t("site.nav.chat")}
      className="relative m-3 scroll-mt-3 lg:sticky lg:top-5 lg:my-5 lg:mr-0 lg:ml-5 lg:h-[calc(100dvh-2.5rem)]"
    >
      <dialog
        ref={drawerRef}
        aria-label={t("chat.history")}
        onClick={(event) => {
          // A click on the backdrop targets the dialog itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="drawer ls-card fixed m-0 my-3 ml-3 h-[calc(100dvh-1.5rem)] max-h-none w-[22rem] max-w-[88vw] text-ink"
      >
        <div className="flex h-full flex-col gap-5 px-5 pt-3 pb-5">
          <div className="flex items-center justify-between">
            <p className="q-4">{t("chat.history")}</p>
            <Button variant="quiet" size="sm" onClick={() => drawerRef.current?.close()} aria-label={t("chat.closeHistory")} className="-mr-2">
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>
          <ChatSessionList
            sessions={sessions}
            activeSessionId={chatId}
            onSelect={openSession}
            onDelete={removeSession}
            onStart={() => {
              drawerRef.current?.close();
              composerRef.current?.querySelector("textarea")?.focus();
            }}
          />
        </div>
      </dialog>
      {dialog}

      {/* Clipped and not hidden: a hidden overflow would keep the field from sticking. */}
      <div onPointerMove={moveLight} data-talking={isEmpty ? undefined : ""} className="ls-color on-color land flex h-full flex-col overflow-clip p-2.5 sm:p-3">
        <span aria-hidden="true" className="sheen" />
        {children}
        <div className="ls-glass flex flex-col lg:min-h-[58%] lg:flex-1">
          <div
            ref={scrollRef}
            onScroll={(event) => {
              const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
              following.current = scrollHeight - scrollTop - clientHeight < STICKY_DISTANCE;
            }}
            role="region"
            aria-label={t("chat.conversation")}
            tabIndex={0}
            className="flex flex-1 flex-col rounded-[20px] px-4 -outline-offset-2 sm:px-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain"
          >
            {isEmpty ? (
              <div className="flex flex-1 flex-col justify-between gap-5 pt-5 pb-2 short:gap-2 short:pt-4">
                <div className="space-y-1.5">
                  <p className={clsx("q-3", intro.greeting.length < 48 && "lg:q-2 short:q-3")}>{rich(intro.greeting, { em: (word) => <em className="accent mr-[0.04em] text-[1.42em]">{word}</em> })}</p>
                  <p className="text-small text-ink-2">{intro.promise}</p>
                </div>
                <ul className="-mx-2">
                  {intro.suggestions.map(({ topic, question }) => {
                    const { icon: Icon, colors } = TOPICS[topic];
                    return (
                      <li key={topic}>
                        <button
                          type="button"
                          data-topic={topic}
                          onClick={(event) => sendFromButton(question, originOf(event.currentTarget.lastElementChild ?? event.currentTarget))}
                          className="q-4 flex min-h-14 w-full items-center gap-3.5 rounded-[18px] px-2 py-1.5 text-left transition-colors hover:bg-shade active:translate-y-px short:min-h-12 short:py-1"
                        >
                          <span aria-hidden="true" className={clsx("ls-icon h-10.5 w-10.5 shrink-0 rounded-[14px] short:h-9.5 short:w-9.5", colors)}>
                            <Icon className="h-5 w-5" strokeWidth={2.25} />
                          </span>
                          <span>{question}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="pt-5">
                {messages.map((message) =>
                  message.role === "user" ? (
                    <Question key={message.id} message={message} />
                  ) : (
                    <Answer key={message.id} message={message} mark={mark} onLineChosen={() => setCurrentId(message.id)} />
                  ),
                )}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <p role="status" className="sr-only">
            {announcement}
          </p>
          <div ref={composerRef} className="sticky bottom-3 z-20 space-y-2 px-1.5 pt-2 sm:px-2.5 lg:static">
            <div role="alert">
              {notice ? (
                <div className="ls-card flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[20px] py-2 pr-2 pl-4">
                  <NoticeLine tone={notice.tone === "error" ? "error" : "info"} className="bg-transparent px-0 py-1">
                    {notice.text}
                  </NoticeLine>
                  {retry ? (
                    <Button variant="pill" onClick={() => sendFromButton(retry.question, undefined, retry.messageIds)}>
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
          </div>
          <div className="flex flex-wrap items-center px-2.5 pt-1.5 pb-1.5">
            <Button variant="quiet" size="sm" onClick={() => drawerRef.current?.showModal()}>
              {t("chat.historyShort")}
            </Button>
            {messages.length > 0 ? (
              <Button variant="quiet" size="sm" onClick={startNewChat}>
                {t("chat.new")}
              </Button>
            ) : (
              <span className="hidden px-2.5 text-fine text-ink-2 sm:block">{t("chat.input.hint")}</span>
            )}
          </div>
        </div>
        <p className="px-4 pt-3 pb-1.5 text-fine sm:px-5">{t("site.chat.notice")}</p>
      </div>
      {object}
    </section>
  );
}

function scrollsItself(column: HTMLElement): boolean {
  return getComputedStyle(column).overflowY === "auto";
}

/** Space above a question that has been scrolled to the top. */
const READING_MARGIN = 24;

/** On a phone the page scrolls: a new question goes to the top, unless it is well in view. */
function bringIntoReading(question: HTMLElement) {
  const { top } = question.getBoundingClientRect();
  if (top < READING_MARGIN || top > window.innerHeight * 0.4) {
    window.scrollBy({ top: top - READING_MARGIN, behavior: "instant" });
  }
}

/** Keeps the end of the answer in view, but never pushes its question out at the top. */
function followAnswer(column: HTMLElement, end: HTMLElement | null, composer: HTMLElement | null) {
  const question = [...column.querySelectorAll("[data-question]")].at(-1);
  if (!question || !end || !composer) return;
  const { top } = question.getBoundingClientRect();
  if (scrollsItself(column)) {
    const room = top - column.getBoundingClientRect().top - READING_MARGIN;
    column.scrollTop = Math.min(column.scrollHeight, column.scrollTop + Math.max(room, 0));
    return;
  }
  const hidden = end.getBoundingClientRect().bottom - (window.innerHeight - composer.offsetHeight);
  // Further away means that the visitor has scrolled up, or on to the price list.
  if (hidden <= 0 || hidden > 2 * STICKY_DISTANCE) return;
  window.scrollBy({ top: Math.min(hidden, Math.max(top - READING_MARGIN, 0)), behavior: "instant" });
}
