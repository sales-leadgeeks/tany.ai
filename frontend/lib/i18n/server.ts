import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";

import { MESSAGES, type Messages } from "@/messages";

import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALE_HEADER, type Locale } from "./config";
import { createI18n } from "./index";

/** The language of the current request. */
export async function getLocale(): Promise<Locale> {
  const fromAddress = (await headers()).get(LOCALE_HEADER);
  if (isLocale(fromAddress)) return fromAddress;
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(chosen) ? chosen : DEFAULT_LOCALE;
}

const forLocale = cache((locale: Locale) => createI18n(locale, MESSAGES[locale]));

/** Texts and formats for Server Components, Server Actions and route handlers. */
export async function getI18n() {
  return forLocale(await getLocale());
}

/** The message groups that client components below a layout or page need. */
export async function getMessages<Group extends keyof Messages>(...groups: Group[]): Promise<Pick<Messages, Group>> {
  const messages = MESSAGES[await getLocale()];
  return Object.fromEntries(groups.map((group) => [group, messages[group]])) as Pick<Messages, Group>;
}
