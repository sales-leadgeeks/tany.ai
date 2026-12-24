import type { KnowledgeProfile } from "./knowledge";

export type ContactLinks = { email: string | null; whatsApp: string | null };

/** Turns a phone number as people write it into a wa.me link. */
export function whatsAppLink(phone: string | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  // Local Indonesian numbers start with 0 instead of the country code.
  return `https://wa.me/${digits.replace(/^0/, "62")}`;
}

export function contactLinks(profile: KnowledgeProfile): ContactLinks {
  return {
    email: profile.email ? `mailto:${profile.email}` : null,
    whatsApp: whatsAppLink(profile.phone),
  };
}
