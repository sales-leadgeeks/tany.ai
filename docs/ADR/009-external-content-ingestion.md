# ADR-009: External Content Sync via Sitemap + HTML Scraping

- **Status:** Accepted
- **Introduced in:** v1.1.0

## Context

The owner's external portfolio (noahis.me) has projects, articles, and services that should be incorporated into the knowledge base automatically.

## Decision

- Crawl XML sitemaps to discover pages.
- Parse JSON-LD structured data and HTML content via `goquery`.
- Store normalized items with SHA-256 content hash for deduplication.
- Respect `robots.txt`, ETag, and `Last-Modified` headers.
- Enforce SSRF protections (HTTPS-only, public IP validation, domain allowlist).
- Run the sync from `cmd/external-sync` on a schedule (GitHub Actions cron) and on demand from the admin panel.

## Consequences

- **Positive:** Works with any website that has a standard sitemap. Hash-based deduplication prevents duplicate entries. Scheduled via GitHub Actions cron.
- **Negative:** Fragile when target sites change HTML structure. Requires domain allowlist maintenance.

## Alternatives Considered

- **API-based integrations:** Too restrictive; requires custom integration per platform.
- **RSS feeds:** Limited metadata compared to HTML/JSON-LD parsing.
- **Push webhooks:** Requires the source site to know about this one and exposes a public endpoint.
