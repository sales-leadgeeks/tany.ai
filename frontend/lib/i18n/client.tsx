"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { Messages } from "@/messages";

import type { Locale } from "./config";
import { createI18n, type I18n } from "./index";

type ContextValue = { i18n: I18n; messages: Partial<Messages> };

const I18nContext = createContext<ContextValue | null>(null);

type I18nProviderProps = {
  /** Only needed for the outermost provider. */
  locale?: Locale;
  /** Added to the groups of the providers above, so a page only sends what it uses. */
  messages: Partial<Messages>;
  children: ReactNode;
};

export function I18nProvider({ locale, messages, children }: I18nProviderProps) {
  const parent = useContext(I18nContext);
  const language = locale ?? parent?.i18n.locale;
  if (!language) throw new Error("the outermost I18nProvider needs a locale");
  const value = useMemo(() => {
    const merged = { ...parent?.messages, ...messages };
    return { i18n: createI18n(language, merged), messages: merged };
  }, [parent?.messages, messages, language]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Texts and formats for client components. */
export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n needs an I18nProvider above it");
  return context.i18n;
}
