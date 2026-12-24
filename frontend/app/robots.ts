import type { MetadataRoute } from "next";

import { siteOrigin } from "@/lib/site";

// The build cannot know which sites the server will answer for.
export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/login", "/api/", "/403"] },
    sitemap: `${await siteOrigin()}/sitemap.xml`,
  };
}
