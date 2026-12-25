import { apiFetch } from "./api-client";
import { KNOWLEDGE_TAG } from "./knowledge-tag";
import { isMultiTenant, siteOrigin } from "./site";

export type KnowledgeProfile = {
  name: string;
  title?: string;
  bio?: string;
  email?: string;
  phone?: string;
  location?: string;
  avatarUrl?: string;
  updatedAt?: string;
};

export type KnowledgeSkill = {
  name: string;
};

export type KnowledgeService = {
  id: string;
  name: string;
  description?: string;
  currency?: string;
  durationLabel?: string;
  priceRange?: string[];
  order: number;
};

export type KnowledgeProject = {
  id: string;
  title: string;
  description?: string;
  techStack: string[];
  projectUrl?: string;
  category?: string;
  durationLabel?: string;
  priceLabel?: string;
  budgetLabel?: string;
  isFeatured: boolean;
  order: number;
};

export type KnowledgeBase = {
  profile: KnowledgeProfile;
  skills: KnowledgeSkill[];
  services: KnowledgeService[];
  projects: KnowledgeProject[];
};

// Short, because changes that do not come from an admin form (a finished sync,
// another web server's admin action) only show up once the copy expires.
const DEFAULT_CACHE_SECONDS = 60;

function cacheSeconds(): number {
  const configured = Number(process.env.KNOWLEDGE_CACHE_SECONDS || DEFAULT_CACHE_SECONDS);
  return Number.isInteger(configured) && configured >= 0 ? configured : DEFAULT_CACHE_SECONDS;
}

/**
 * When the API answers with an error, Next.js goes on using the old copy. That is
 * right for an outage and wrong for a site that was deleted, so with several sites a
 * copy lives for an hour at most: the hour is part of what it is stored under.
 */
function siteHeaders(origin: string): Record<string, string> {
  // Tells the API whose content it is. Next.js caches one copy per set of headers.
  return { Origin: origin, "X-Copy-Hour": String(Math.floor(Date.now() / 3_600_000)) };
}

/**
 * The public knowledge base, for Server Components. It is cached so that page
 * views do not each cost an API request, which the API limits per address. The
 * request ID is left out, because Next.js would cache one copy per ID.
 */
export async function fetchKnowledgeBase(): Promise<KnowledgeBase> {
  const seconds = cacheSeconds();
  return apiFetch<KnowledgeBase>("/api/v1/knowledge-base", {
    ...(isMultiTenant() ? { headers: siteHeaders(await siteOrigin()) } : {}),
    ...(seconds > 0 ? { next: { revalidate: seconds, tags: [KNOWLEDGE_TAG] } } : { cache: "no-store" }),
  });
}
