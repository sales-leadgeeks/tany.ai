"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";

/** The API rejects longer questions. */
const MAX_LENGTH = 2000;

const SHORTCUTS = [
  {
    label: "/harga",
    description: "Lihat struktur paket dan kisaran biaya",
    value: "Bisakah jelaskan paket harga layanan Anda?",
  },
  {
    label: "/konsultasi",
    description: "Tanya proses konsultasi awal",
    value: "Bagaimana proses konsultasi awal jika saya ingin mulai?",
  },
  {
    label: "/durasi",
    description: "Estimasi durasi pengerjaan proyek",
    value: "Berapa estimasi durasi untuk proyek standar?",
  },
];

type ChatInputProps = {
  onSend: (message: string) => Promise<void> | void;
  /** An answer is still arriving, whoever asked the question. */
  answering?: boolean;
};

export function ChatInput({ onSend, answering = false }: ChatInputProps) {
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const sendingRef = useRef(false);
  const refocusRef = useRef(false);
  const busy = answering || isSending;

  const send = async () => {
    const question = message.trim();
    // The ref is set synchronously; the state updates too late to stop a double Enter.
    if (!question || answering || sendingRef.current) return;
    sendingRef.current = true;
    refocusRef.current = true;
    setIsSending(true);
    setMessage("");
    try {
      await onSend(question);
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  // A disabled textarea loses focus, so give it back once it is enabled again.
  // refocusRef keeps this from firing on mount.
  useEffect(() => {
    if (isSending || !refocusRef.current) return;
    refocusRef.current = false;
    textareaRef.current?.focus({ preventScroll: true });
  }, [isSending]);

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
    } else if (event.key === "/" && message === "") {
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
          className="absolute inset-x-0 bottom-full z-30 mb-2 space-y-2 rounded-2xl border border-border bg-popover p-4 shadow-xl"
        >
          <p id="chat-shortcuts" className="text-xs font-semibold text-muted-foreground">
            Perintah cepat
          </p>
          <ul ref={menuRef} aria-labelledby="chat-shortcuts" className="space-y-2">
            {SHORTCUTS.map((shortcut) => (
              <li key={shortcut.label}>
                <button
                  type="button"
                  onClick={() => {
                    setMessage(shortcut.value);
                    closeShortcuts();
                  }}
                  className="flex w-full flex-col gap-0.5 rounded-xl border border-border px-4 py-2.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="text-sm font-semibold">{shortcut.label}</span>
                  <span className="text-xs text-muted-foreground">{shortcut.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="flex w-full items-end gap-2 rounded-3xl border border-input bg-card p-2 pl-4 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40"
      >
        <textarea
          ref={textareaRef}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleInputKeyDown}
          aria-label="Pertanyaan Anda"
          placeholder="Tanyakan layanan, harga, …"
          rows={1}
          maxLength={MAX_LENGTH}
          enterKeyHint="send"
          disabled={busy}
          className="max-h-40 min-h-11 flex-1 resize-none self-center bg-transparent py-2.5 text-base leading-6 text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground sm:text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="btn-accent inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
          {busy ? "Menjawab…" : "Kirim"}
        </button>
      </form>
      <p className="mt-2 hidden px-4 text-xs text-muted-foreground sm:block">
        Ketik / untuk perintah cepat, Shift+Enter untuk baris baru.
      </p>
    </div>
  );
}
