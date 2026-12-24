import type { Messages } from "@/messages";

import type { Locale } from "./config";
import { createFormat, type Format } from "./format";
import { createTranslate, type Translate } from "./translator";

export type I18n = { locale: Locale; t: Translate; format: Format };

export function createI18n(locale: Locale, messages: Partial<Messages>): I18n {
  const t = createTranslate(locale, messages);
  return { locale, t, format: createFormat(locale, t) };
}
