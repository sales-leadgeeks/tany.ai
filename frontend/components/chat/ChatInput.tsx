"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/admin/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { useHydrated } from "@/lib/use-hydrated";

/** The API rejects longer questions. */
const MAX_LENGTH = 2000;

const SHORTCUTS = ["price", "consultation", "duration"] as const;

type ChatInputProps = {
  onSend: (message: string) => Promise<void> | void;
  /** An answer is still arriving, whoever asked the question. */
  answering?: boolean;
};

export function ChatInput({ onSend, answering = false }: ChatInputProps) {
  const { t } = useI18n();
  const hydrated = useHydrated();
  const [isSending, setIsSending] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const sendingRef = useRef(false);
  const busy = answering || isSending;

  // The text lives in the textarea alone, so that it survives when a visitor
  // starts to type before React has taken over the page.
  const write = (text: string) => {
    if (textareaRef.current) textareaRef.current.value = text;
  };

  const send = async () => {
    const question = textareaRef.current?.value.trim();
    // The ref is set synchronously; the state updates too late to stop a double Enter.
    if (!question) textareaRef.current?.focus();
    if (!question || answering || sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    write("");
    try {
      await onSend(question);
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  useEffect(() => {
    if (showShortcuts) menuRef.current?.querySelector("button")?.focus();
  }, [showShortcuts]);

  const closeShortcuts = () => {
    setShowShortcuts(false);
    textareaRef.current?.focus();
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      // Enter also confirms a suggestion of an input method editor (keyCode 229).
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      void send();
    } else if (event.key === "/" && event.currentTarget.value === "") {
      event.preventDefault();
      setShowShortcuts(true);
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll("button") ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      closeShortcuts();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey) {
      // Focus moves before the character is typed, so it lands in the textarea.
      closeShortcuts();
    }
  };

  return (
    <div className="relative">
      {showShortcuts ? (
        <div
          onKeyDown={handleMenuKeyDown}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setShowShortcuts(false);
          }}
          className="absolute inset-x-0 bottom-full z-30 mb-2 rounded-card border border-ink bg-sheet px-5 pt-4 pb-2 shadow-float transition-[opacity,transform] duration-(--t-ui) motion-safe:starting:translate-y-1.5 starting:opacity-0"
        >
          <p id="chat-shortcuts" className="pb-2 text-fine text-ink-2">
            {t("chat.shortcuts.title")}
          </p>
          <ul ref={menuRef} aria-labelledby="chat-shortcuts">
            {SHORTCUTS.map((shortcut) => (
              <li key={shortcut} className="border-t border-rule">
                <button
                  type="button"
                  onClick={() => {
                    write(t(`chat.shortcuts.${shortcut}.question`));
                    closeShortcuts();
                  }}
                  className="flex w-full items-baseline gap-3 py-2.5 text-left hover:underline hover:underline-offset-4"
                >
                  <span className="w-24 shrink-0 text-small font-semibold">{t(`chat.shortcuts.${shortcut}.label`)}</span>
                  <span className="text-small text-ink-2">{t(`chat.shortcuts.${shortcut}.description`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        data-ask-field=""
        // The button follows the corner of the field: its radius less the space between them.
        className="relative flex w-full items-end gap-2 rounded-card border border-ink bg-ask-field p-1.5 pl-4.5 shadow-(--card) outline-ink transition-shadow [--control-radius:0.9375rem] focus-within:outline-2 hover:shadow-float short:p-1 short:pl-4.5 short:[--control-radius:1.0625rem]"
      >
        <span data-example="" aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-22 left-4.5 my-auto h-6 overflow-hidden leading-6 whitespace-nowrap max-lg:text-small max-lg:leading-6" />
        <textarea
          ref={textareaRef}
          // The bar below the price list leads here. On a phone the field then stands at the
          // bottom, with the conversation above it.
          id="question"
          onKeyDown={handleInputKeyDown}
          aria-label={t("chat.input.label")}
          placeholder={t("chat.input.placeholder")}
          rows={1}
          maxLength={MAX_LENGTH}
          enterKeyHint="send"
          className="max-lg:scroll-mt-[calc(100dvh-16rem)] max-h-40 min-h-11 min-w-0 flex-1 resize-none self-center bg-transparent py-2.5 text-text leading-6 outline-none [field-sizing:content] placeholder:text-ink-2"
        />
        <button
          type="submit"
          disabled={!hydrated}
          // Not disabled, or the button would lose the focus while the answer arrives.
          aria-disabled={busy || undefined}
          className={buttonClass({ className: "min-w-18 md:min-h-11" })}
        >
          {t("chat.input.send")}
        </button>
      </form>
    </div>
  );
}
