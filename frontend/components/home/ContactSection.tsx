import { Mail, MessageCircle } from "lucide-react";

import { buttonClass } from "@/components/admin/ui/button";
import { contactLinks } from "@/lib/contact";
import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProfile } from "@/lib/knowledge";

import { LeadForm } from "./LeadForm";
import { Section } from "./Section";

export async function ContactSection({ profile }: { profile: KnowledgeProfile }) {
  const { t } = await getI18n();
  const { email, whatsApp } = contactLinks(profile);
  return (
    <Section
      id="contact"
      eyebrow={t("site.nav.contact")}
      title={t("site.contact.title")}
      description={t("site.contact.description")}
    >
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="relative overflow-hidden rounded-3xl border border-border bg-card/80 p-6 sm:p-8">
          <LeadForm />
        </div>
        {email || whatsApp ? (
          <div className="space-y-4 rounded-3xl border border-border bg-card/80 p-6 sm:p-8">
            <h3 className="font-semibold">{t("site.contact.direct")}</h3>
            <div className="flex flex-col gap-3">
              {email ? (
                <a href={email} className={buttonClass({ variant: "secondary" })}>
                  <Mail className="h-4 w-4" aria-hidden="true" /> {t("site.contact.email")}
                </a>
              ) : null}
              {whatsApp ? (
                <a
                  href={whatsApp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass({ variant: "secondary" })}
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
                  <span className="sr-only">{t("common.newTab")}</span>
                </a>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Section>
  );
}
