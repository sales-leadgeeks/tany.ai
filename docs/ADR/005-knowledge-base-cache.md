# ADR-005: In-Memory Knowledge Base Cache with Distributed Invalidation

- **Status:** Accepted, amended in v2.0.0
- **Introduced in:** v1.0.0

## Context

The knowledge base is put together from several tables and read for every chat
question and page view. Changes have to be visible at once: an owner who corrects a
price must not find the old one in an answer.

## Decision

- Each instance keeps the assembled knowledge base in memory. Requests that need the
  same version share one load.
- `tenants.knowledge_version` holds a number that every change of the owner's content
  advances. **Each read compares it** with the version in memory, which is one lookup
  by primary key. A change through any instance is therefore visible on all of them.
- The TTL (`KB_CACHE_TTL_SECONDS`) only matters for changes nobody announced, such
  as edits made directly in the database.
- When the version cannot be read, the last known data is served.
- Over HTTP, the endpoint has an ETag and
  `Cache-Control: public, max-age=60, stale-while-revalidate=300, stale-if-error=86400`,
  so that a CDN can answer most requests and all of them during an outage.

**Amendment.** Until v1.3 instances asked for the version only every half TTL. Edits
took up to a minute to reach the others, and visitors got old and new prices in turn.

## Consequences

- **Positive:** The same answer everywhere, no additional service, and five queries
  become one.
- **Negative:** One query per read remains. Reads are rare compared with what
  PostgreSQL handles.

## Alternatives Considered

- **`LISTEN`/`NOTIFY`:** No query per read, but one more connection per instance, and
  messages are lost while it reconnects.
- **Redis:** Another service to run and pay for.
- **CDN caching only:** Chat answers read the data inside the API.
