# Architecture Decision Records

One file per decision. Numbers are never reused; a decision that replaces an
older one gets a new number and marks the old one as superseded. Smaller,
reversible choices go in [`../DECISIONS.md`](../DECISIONS.md).

| ADR | Decision | Status |
|---|---|---|
| [001](001-go-gin-backend.md) | Go + Gin for Backend | Accepted |
| [002](002-nextjs-app-router.md) | Next.js App Router for Frontend | Accepted |
| [003](003-postgresql-single-database.md) | PostgreSQL as Single Database | Accepted |
| [004](004-jwt-bff-auth.md) | JWT with BFF Pattern for Authentication | Accepted |
| [005](005-knowledge-base-cache.md) | In-Memory Knowledge Base Cache with Distributed Invalidation | Accepted |
| [006](006-storage-driver-abstraction.md) | Supabase/S3 Dual Storage Driver | Accepted |
| [007](007-monorepo-structure.md) | Monorepo Structure | Accepted |
| [008](008-grounded-prompt-with-fallback.md) | Grounded Prompt with Deterministic Fallback | Accepted |
| [009](009-external-content-ingestion.md) | External Content Sync via Sitemap + HTML Scraping | Accepted |
| [010](010-openai-embeddings.md) | OpenAI Embeddings for Personalization | Superseded by 016 |
| [011](011-application-rate-limiting.md) | Rate Limiting at Application Level | Accepted |
| [012](012-in-process-background-jobs.md) | Background Jobs with Single-Instance Constraint | Superseded by 014 |
| [013](013-visitor-owned-conversations.md) | Visitor-Owned Conversations | Accepted |
| [014](014-coordinated-background-jobs.md) | Background Jobs Coordinated by PostgreSQL | Accepted |
| [015](015-ai-provider-platform.md) | Interchangeable AI Providers with a Fallback Chain | Accepted |
| [016](016-embedding-dimensions.md) | Interchangeable Embedding Models in a Fixed 1536 Dimensions | Accepted |
| [017](017-internationalization.md) | Two Languages with Typed Message Files | Accepted |
| [018](018-api-versioning.md) | API Versioning and Deprecation | Accepted |
| [019](019-multi-tenancy.md) | Several Owners in One Installation | Accepted |

## Template

```markdown
# ADR-NNN: Title

- **Status:** Accepted
- **Introduced in:** vX.Y.Z

## Context
## Decision
## Consequences
## Alternatives Considered
```
