import { contactLinks } from "@/lib/contact";
import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProfile } from "@/lib/knowledge";

import { SectionLinks, type SiteSection } from "./SiteHeader";

const linkClass =
  "font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export async function SiteFooter({ profile, sections }: { profile: KnowledgeProfile; sections: SiteSection[] }) {
  const { t } = await getI18n();
  const { email, whatsApp } = contactLinks(profile);
  return (
    <footer className="relative border-t border-border bg-card/80">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 text-sm sm:grid-cols-[2fr_1fr_1fr] lg:px-10">
        <div className="space-y-2">
          <p className="font-display text-lg font-semibold">{profile.name || "tany.ai"}</p>
          {profile.title ? <p className="text-muted-foreground">{profile.title}</p> : null}
          {profile.location ? <p className="text-muted-foreground">{profile.location}</p> : null}
        </div>
        <nav aria-label={t("site.nav.footer")} className="space-y-3">
          <h2 className="font-semibold">{t("site.footer.explore")}</h2>
          <SectionLinks sections={sections} className="space-y-2" />
        </nav>
        {email || whatsApp ? (
          <div className="space-y-3">
            <h2 className="font-semibold">{t("site.footer.contact")}</h2>
            <ul className="space-y-2">
              {email ? (
                <li>
                  <a href={email} className={`${linkClass} break-all`}>
                    {profile.email}
                  </a>
                </li>
              ) : null}
              {whatsApp ? (
                <li>
                  <a href={whatsApp} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    {profile.phone}
                    <span className="sr-only"> {t("site.footer.whatsApp")}</span>
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
      <p className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} {profile.name || "tany.ai"} · {t("site.footer.credit")}
      </p>
    </footer>
  );
}
