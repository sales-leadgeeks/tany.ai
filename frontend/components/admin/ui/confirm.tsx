"use client";

import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { clsx } from "clsx";

import { useI18n } from "@/lib/i18n/client";

import { Button } from "./button";
import { Input } from "./input";

type Question = {
  title: string;
  /** What will happen, and that it cannot be undone. */
  description?: ReactNode;
  /** Says what the button does, like the one that opened the dialog. */
  action: string;
  cancel?: string;
  /** Things that cannot be brought back get the colour of errors. */
  danger?: boolean;
  /** The action stays locked until this has been typed. */
  typed?: { label: string; text: string };
};

/**
 * Asks before something that cannot be undone. `confirm` resolves to the answer; render
 * `dialog` anywhere in the component. The browser keeps the focus inside, closes it with
 * Escape and gives the focus back. On the public page it is a raised card.
 */
export function useConfirm({ raised = false }: { raised?: boolean } = {}) {
  const { t } = useI18n();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const answer = useRef<(yes: boolean) => void>(() => {});
  const [question, setQuestion] = useState<Question | null>(null);
  const [typed, setTyped] = useState("");

  const confirm = (next: Question): Promise<boolean> => {
    // The buttons have to be there before the browser looks for something to focus.
    flushSync(() => {
      setQuestion(next);
      setTyped("");
    });
    ref.current?.showModal();
    return new Promise((resolve) => (answer.current = resolve));
  };
  const close = (yes: boolean) => {
    answer.current(yes);
    answer.current = () => {};
    ref.current?.close();
  };
  const locked = Boolean(question?.typed && typed.trim() !== question.typed.text);

  const dialog = (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={question?.description ? `${id}-text` : undefined}
      onClose={() => close(false)}
      onClick={(event) => {
        // A click on the backdrop targets the dialog itself.
        if (event.target === event.currentTarget) close(false);
      }}
      className={clsx(
        "dialog m-auto w-[26rem] max-w-[calc(100vw-2.5rem)] text-left text-text font-normal text-ink",
        // The material sets a position of its own, but the browser centres only what is fixed.
        raised ? "ls-card fixed" : "rounded-control bg-sheet shadow-float",
      )}
    >
      {question ? (
        // Not a form: the dialog is often inside of one, and answering would submit that.
        <div className="space-y-4 p-6">
          <h2 id={`${id}-title`} className="q-4 break-words">
            {question.title}
          </h2>
          {question.description ? (
            <div id={`${id}-text`} className="text-small break-words text-ink-2">
              {question.description}
            </div>
          ) : null}
          {question.typed ? (
            <Input
              aria-label={question.typed.label}
              placeholder={question.typed.text}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (!locked) close(true);
              }}
            />
          ) : null}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            {/* First in the order of the keyboard, so Enter does not delete anything. */}
            <Button variant={raised ? "pill" : "secondary"} onClick={() => close(false)}>
              {question.cancel ?? t("common.cancel")}
            </Button>
            <Button variant={question.danger ? "destructive" : "primary"} className={raised ? "min-h-11 rounded-[99px] px-5" : undefined} disabled={locked} onClick={() => close(true)}>
              {question.action}
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );

  return { confirm, dialog };
}
