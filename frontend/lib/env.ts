// `||` on purpose: an empty value counts as not set.
/** API address as the browser sees it. */
export const PUBLIC_API_URL = (
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8080"
).replace(/\/+$/, "");

/**
 * API address for the current side. In a container network the Next.js server
 * reaches the API under another name than the browser does (API_INTERNAL_URL).
 */
export const API_BASE_URL =
  typeof window === "undefined" && process.env.API_INTERNAL_URL
    ? process.env.API_INTERNAL_URL.replace(/\/+$/, "")
    : PUBLIC_API_URL;

/**
 * Public origin of this site, for canonical URLs, the sitemap and share previews.
 * Vercel provides its production domain at build time.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")
).replace(/\/+$/, "");

export function resolveApiUrl(path: string): string {
  if (!path.startsWith("/")) {
    throw new Error(`API path must start with / (received ${path})`);
  }
  return `${API_BASE_URL}${path}`;
}
