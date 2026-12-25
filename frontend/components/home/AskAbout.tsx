"use client";

import type { ReactNode } from "react";

import { ask } from "@/lib/ask-event";
import { originOf } from "@/lib/motion";

type AskAboutProps = { question: string; className?: string; children: ReactNode };

/** Asks about one line of the page. Without JavaScript it leads to the chat. */
export function AskAbout({ question, className, children }: AskAboutProps) {
  return (
    <a
      href="#chat"
      onClick={(event) => {
        event.preventDefault();
        ask({ question, origin: originOf(event.currentTarget) });
      }}
      className={className}
    >
      {children}
    </a>
  );
}
