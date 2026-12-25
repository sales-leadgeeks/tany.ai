import { Mail, MessageCircle, type LucideIcon } from "lucide-react";

import { contactLinks } from "@/lib/contact";
import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProfile } from "@/lib/knowledge";

import { LeadForm } from "./LeadForm";
import { PageSection } from "./PageSection";

const LINK = "font-semibold [overflow-wrap:anywhere] underline decoration-control underline-offset-4 hover:decoration-ink";

export async function ContactSection({ profile }: { profile: KnowledgeProfile }) {
  const { t } = await getI18n();
  const { email, whatsApp } = contactLinks(profile);
  return (
    <PageSection id="contact" question={t("site.contact.title")}>
      <div className="ls-card gap-3 p-2.5 sm:p-3 @xl:grid @xl:grid-cols-[minmax(0,1fr)_13.5rem]">
        <div className="space-y-6 px-3.5 pt-5 pb-6 sm:px-6 sm:pt-6">
          <p className="max-w-[26em] text-lead">{t("site.contact.description")}</p>
          <LeadForm />
        </div>
        {email || whatsApp ? (
          <div className="ls-well space-y-4 p-5">
            <h3 className="text-small text-ink-2">{t("site.contact.direct")}</h3>
            <ul className="space-y-5">
              {email ? (
                <li className="flex items-center gap-4 @xl:flex-col @xl:items-start @xl:gap-3">
                  <Tile icon={Mail} />
                  <a href={email} className={LINK}>
                    {profile.email}
                  </a>
                </li>
              ) : null}
              {whatsApp ? (
                <li className="flex items-center gap-4 @xl:flex-col @xl:items-start @xl:gap-3">
                  <Tile icon={MessageCircle} className="[--a:var(--c2)] [--b:var(--c3)]" />
                  <span>
                    <a href={whatsApp} target="_blank" rel="noopener noreferrer" className={LINK}>
                      {profile.phone}
                      <span className="sr-only"> {t("site.footer.whatsApp")}</span>
                    </a>
                    <span aria-hidden="true" className="block text-small text-ink-2">
                      WhatsApp
                    </span>
                  </span>
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
    </PageSection>
  );
}

function Tile({ icon: Icon, className = "" }: { icon: LucideIcon; className?: string }) {
  return (
    <span aria-hidden="true" className={`ls-icon shrink-0 ${className}`}>
      <Icon className="h-6 w-6" strokeWidth={2.25} />
    </span>
  );
}
