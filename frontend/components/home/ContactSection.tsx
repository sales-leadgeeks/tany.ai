import { Mail, MessageCircle } from "lucide-react";

import { buttonClass } from "@/components/admin/ui/button";
import { contactLinks } from "@/lib/contact";
import type { KnowledgeProfile } from "@/lib/knowledge";

import { LeadForm } from "./LeadForm";
import { Section } from "./Section";

export function ContactSection({ profile }: { profile: KnowledgeProfile }) {
  const { email, whatsApp } = contactLinks(profile);
  return (
    <Section
      id="contact"
      eyebrow="Kontak"
      title="Ceritakan kebutuhan Anda"
      description="Kirim pesan singkat dan Anda akan dihubungi lewat email untuk langkah berikutnya."
    >
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="relative overflow-hidden rounded-3xl border border-border bg-card/80 p-6 sm:p-8">
          <LeadForm />
        </div>
        {email || whatsApp ? (
          <div className="space-y-4 rounded-3xl border border-border bg-card/80 p-6 sm:p-8">
            <h3 className="font-semibold">Lebih suka langsung?</h3>
            <div className="flex flex-col gap-3">
              {email ? (
                <a href={email} className={buttonClass({ variant: "secondary" })}>
                  <Mail className="h-4 w-4" aria-hidden="true" /> Email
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
                  <span className="sr-only">(membuka tab baru)</span>
                </a>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Section>
  );
}
