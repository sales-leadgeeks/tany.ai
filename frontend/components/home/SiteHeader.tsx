import { Languages } from "lucide-react";
import Link from "next/link";

import { ButtonLink } from "@/components/admin/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { homePath, LOCALE_NAMES, LOCALES } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";

export type SiteSection = { id: string; label: string };

export async function SiteHeader({ name, sections }: { name: string; sections: SiteSection[] }) {
  const { t, locale } = await getI18n();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6 lg:px-10">
        <Link
          href={homePath(locale)}
          className="min-w-0 truncate font-display text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {name}
        </Link>
        <nav aria-label={t("site.nav.main")} className="hidden md:block">
          <SectionLinks sections={sections} className="flex gap-6 text-sm" />
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <nav aria-label={t("common.language.label")}>
            {LOCALES.filter((other) => other !== locale).map((other) => (
              // A full page load: the language belongs to the document itself.
              <a
                key={other}
                href={homePath(other)}
                hrefLang={other}
                lang={other}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Languages className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{LOCALE_NAMES[other]}</span>
              </a>
            ))}
          </nav>
          <ThemeToggle />
          <ButtonLink href="#contact" size="sm">
            {t("site.nav.contactButton")}
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}

export function SectionLinks({ sections, className }: { sections: SiteSection[]; className?: string }) {
  return (
    <ul className={className}>
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            className="font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {section.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
