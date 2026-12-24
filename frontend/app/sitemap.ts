import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { languageAlternates } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = languageAlternates();
  return LOCALES.map((locale) => ({
    url: languages[locale],
    changeFrequency: "weekly",
    priority: 1,
    alternates: { languages },
  }));
}
