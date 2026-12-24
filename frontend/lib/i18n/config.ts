export const LOCALES = ["id", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "id";

/** Language of the pages without a language in their address: login and admin. */
export const LOCALE_COOKIE = "ta_locale";

/** Set by proxy.ts for pages whose address decides the language. */
export const LOCALE_HEADER = "x-locale";

/** Names in their own language, for the switcher. */
export const LOCALE_NAMES: Record<Locale, string> = { id: "Indonesia", en: "English" };

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** Address of the public page in a language. The default language has no prefix. */
export function homePath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? "/" : `/${locale}`;
}
