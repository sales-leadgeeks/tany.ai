import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { languageAlternates } from "@/lib/seo";
import { siteOrigin } from "@/lib/site";

// The build cannot know which sites the server will answer for.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const languages = languageAlternates(await siteOrigin());
  return LOCALES.map((locale) => ({
    url: languages[locale],
    changeFrequency: "weekly",
    priority: 1,
    alternates: { languages },
  }));
}
