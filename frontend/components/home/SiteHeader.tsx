import { clsx } from "clsx";

import { ThemeToggle } from "@/components/ThemeToggle";
import { homePath, LOCALE_NAMES, LOCALES } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";

export type SiteSection = { id: string; label: string };

const LINK = "inline-flex min-h-11 items-center text-small font-semibold underline-offset-4 hover:underline";

/** The sections of the page, the language and the theme. On wide screens it stays above the sheet. */
export async function SiteHeader({ sections }: { sections: SiteSection[] }) {
  const { t, locale } = await getI18n();
  return (
    <header className="flex items-center justify-between gap-4 bg-ask px-5 sm:px-8 lg:fixed lg:inset-x-0 lg:top-0 lg:left-(--ask-width) lg:z-30 lg:justify-end lg:gap-8 lg:bg-sheet lg:px-14 edge-on-scroll max-lg:border-0">
      <nav aria-label={t("site.nav.main")}>
        <ul className="flex gap-4 sm:gap-6">
          {sections.map(({ id, label }) => (
            // From lg on the chat is always in view.
            <li key={id} className={clsx(id === "chat" && "hidden sm:block lg:hidden")}>
              <a href={`#${id}`} className={LINK}>
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex items-center gap-1 sm:gap-3">
        <nav aria-label={t("common.language.label")}>
          {LOCALES.filter((other) => other !== locale).map((other) => (
            // A full page load: the language belongs to the document itself.
            <a key={other} href={homePath(other)} hrefLang={other} lang={other} className={clsx(LINK, "px-1")}>
              <span aria-hidden="true" className="uppercase sm:hidden">
                {other}
              </span>
              <span className="sr-only sm:not-sr-only">{LOCALE_NAMES[other]}</span>
            </a>
          ))}
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
