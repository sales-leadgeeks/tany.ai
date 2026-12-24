import type { KnowledgeBase, KnowledgeService } from "./knowledge";

function offer(service: KnowledgeService) {
  const amounts = (service.priceRange ?? [])
    .map((entry) => Number(entry.replace(/^[A-Za-z]{3}\s*/, "")))
    .filter((amount) => Number.isFinite(amount));
  return {
    "@type": "Offer",
    itemOffered: { "@type": "Service", name: service.name, description: service.description || undefined },
    priceSpecification:
      amounts.length && service.currency
        ? {
            "@type": "PriceSpecification",
            priceCurrency: service.currency,
            minPrice: Math.min(...amounts),
            maxPrice: Math.max(...amounts),
          }
        : undefined,
  };
}

/** schema.org description of the owner and their services, for search engines. */
export function structuredData({ profile, skills, services }: KnowledgeBase, origin: string) {
  const contact = {
    email: profile.email || undefined,
    telephone: profile.phone || undefined,
    image: profile.avatarUrl || undefined,
    address: profile.location || undefined,
  };
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": `${origin}/#person`,
        name: profile.name,
        jobTitle: profile.title || undefined,
        description: profile.bio || undefined,
        url: origin,
        knowsAbout: skills.length ? skills.map((skill) => skill.name) : undefined,
        ...contact,
      },
      {
        "@type": "ProfessionalService",
        "@id": `${origin}/#service`,
        name: profile.name,
        url: origin,
        founder: { "@id": `${origin}/#person` },
        makesOffer: services.length ? services.map(offer) : undefined,
        ...contact,
      },
    ],
  };
}

/** JSON for a script element. Escaping "<" keeps the content from closing the element. */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
