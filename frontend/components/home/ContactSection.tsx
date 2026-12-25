import { contactLinks } from "@/lib/contact";
import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProfile } from "@/lib/knowledge";

import { LeadForm } from "./LeadForm";
import { PageSection } from "./PageSection";

const LINK = "font-semibold break-words underline decoration-control underline-offset-4 hover:decoration-ink";

export async function ContactSection({ profile }: { profile: KnowledgeProfile }) {
  const { t } = await getI18n();
  const { email, whatsApp } = contactLinks(profile);
  return (
    <PageSection id="contact" question={t("site.contact.title")}>
      <div className="max-w-[40rem] space-y-6">
        <p>{t("site.contact.description")}</p>
        <div className="card px-4 py-6 sm:p-7 lg:-mx-7">
          <LeadForm />
        </div>
        {email || whatsApp ? (
          <div className="pt-2">
            <h3 className="font-semibold">{t("site.contact.direct")}</h3>
            <ul className="mt-1 flex flex-wrap gap-x-8">
              {email ? (
                <li className="flex min-h-11 items-center">
                  <a href={email} className={LINK}>
                    {profile.email}
                  </a>
                </li>
              ) : null}
              {whatsApp ? (
                <li className="flex min-h-11 items-center">
                  <a href={whatsApp} target="_blank" rel="noopener noreferrer" className={LINK}>
                    {profile.phone}
                    <span className="sr-only"> {t("site.footer.whatsApp")}</span>
                  </a>
                  <span aria-hidden="true" className="ml-2 text-small text-ink-2">
                    WhatsApp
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
