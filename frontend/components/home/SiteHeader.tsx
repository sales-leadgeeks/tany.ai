import { ThemeToggle } from "@/components/ThemeToggle";
import { homePath, LOCALE_NAMES, LOCALES } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";

import { SectionNav, type SiteSection } from "./SectionNav";

/** The sections of the page, the language and the theme, on a dark pill above everything. */
export async function SiteHeader({ sections }: { sections: SiteSection[] }) {
  const { t, locale } = await getI18n();
  return (
    <header className="ls-night on-night z-30 mx-3 mt-3 flex items-center justify-between gap-1 rounded-[99px] px-1.5 py-0.5 lg:fixed lg:top-5 lg:right-10 lg:m-0 lg:gap-2">
      <SectionNav label={t("site.nav.main")} sections={sections} />
      <div className="flex items-center max-[23rem]:-mr-1">
        <nav aria-label={t("common.language.label")}>
          {LOCALES.filter((other) => other !== locale).map((other) => (
            // A full page load: the language belongs to the document itself.
            <a
              key={other}
              href={homePath(other)}
              hrefLang={other}
              lang={other}
              className="inline-flex min-h-11 items-center rounded-[99px] px-3 text-small font-semibold hover:underline max-[23rem]:px-2 hover:underline-offset-4"
            >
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
