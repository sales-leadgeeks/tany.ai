import { SITE_URL } from "./env";
import { DEFAULT_LOCALE, homePath, LOCALES, type Locale } from "./i18n/config";

/** The addresses of the public page per language, for hreflang. */
export function languageAlternates(): Record<Locale | "x-default", string> {
  const address = (locale: Locale) => new URL(homePath(locale), SITE_URL).toString();
  return {
    ...(Object.fromEntries(LOCALES.map((locale) => [locale, address(locale)])) as Record<Locale, string>),
    "x-default": address(DEFAULT_LOCALE),
  };
}

export const OPEN_GRAPH_LOCALES: Record<Locale, string> = { id: "id_ID", en: "en_US" };

export const CARD_SIZE = { width: 1200, height: 630 };
