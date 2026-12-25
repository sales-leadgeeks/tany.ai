"use client";

import { useI18n } from "@/lib/i18n/client";
import { LOCALE_NAMES, LOCALES } from "@/lib/i18n/config";
import { setLocaleAction } from "@/app/locale-action";

/** Changes the language of pages that take it from a cookie: login and admin. */
export function LanguageSwitcher() {
  const { t, locale } = useI18n();
  return (
    <form action={setLocaleAction} aria-label={t("common.language.label")}>
      {LOCALES.filter((other) => other !== locale).map((other) => (
        <button
          key={other}
          type="submit"
          name="locale"
          value={other}
          lang={other}
          className="inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4"
        >
          {LOCALE_NAMES[other]}
        </button>
      ))}
    </form>
  );
}
