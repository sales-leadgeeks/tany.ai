# ADR-005: In-Memory Knowledge Base Cache with Distributed Invalidation

- **Status:** Accepted
- **Introduced in:** v1.0.0, extended in v1.3.0

## Context

Knowledge Base aggregation queries multiple tables (profile, skills, services, projects, external items) and is called on every chat request and public page load. Caching is essential, but the cache must refresh immediately after admin edits.

## Decision

- In-memory cache with configurable TTL (default 60 seconds) and single-flight lock to prevent thundering herd.
- Distributed invalidation via a `knowledge_base_cache_version` table in PostgreSQL. Each instance polls this version; CRUD operations bump the version, forcing other instances to evict their cache.
- ETag and `X-Cache` headers for HTTP-level caching.

## Consequences

- **Positive:** Sub-millisecond cache reads. No external infrastructure (Redis). Eventual consistency across instances within one poll interval.
- **Negative:** Slight staleness window on non-writing instances. Requires running the `knowledge_base_cache_version` migration before multi-instance deployment.

## Alternatives Considered

- **Redis:** Adds infrastructure dependency and cost. Overkill for current traffic levels.
- **CDN caching only:** Insufficient for dynamic, admin-editable content.
