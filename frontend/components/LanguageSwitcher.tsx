"use client";

import { clsx } from "clsx";
import { Languages } from "lucide-react";

import { useI18n } from "@/lib/i18n/client";
import { LOCALE_NAMES, LOCALES } from "@/lib/i18n/config";
import { setLocaleAction } from "@/app/locale-action";

/** Changes the language of pages that take it from a cookie: login and admin. */
export function LanguageSwitcher({ className }: { className?: string }) {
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
          className={clsx(
            "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2",
            className,
          )}
        >
          <Languages className="h-4 w-4" aria-hidden="true" />
          {LOCALE_NAMES[other]}
        </button>
      ))}
    </form>
  );
}
