# ADR-003: PostgreSQL as Single Database

- **Status:** Accepted
- **Introduced in:** v1.0.0, extended in v1.3.0

## Context

The application requires relational data (users, CRUD entities), vector similarity search (AI personalization), and flexible semi-structured storage (analytics metadata, external item metadata).

## Decision

Use PostgreSQL as the sole database with `pgvector` for vector operations and `pgcrypto` for UUID generation. Store all data — relational, vector, and JSONB — in one database.

## Consequences

- **Positive:** Single database simplifies operations, backups, and transactions. `pgvector` avoids the cost and complexity of a separate vector database (Pinecone, Milvus). JSONB provides schema flexibility where needed.
- **Negative:** Vertical scaling only. Vector search performance may degrade at very large embedding counts without careful index tuning (IVFFlat `lists` parameter).

## Alternatives Considered

- **PostgreSQL + Pinecone:** Separate vector DB adds operational overhead and network latency for similarity queries.
- **MongoDB:** Lacks mature vector search and strong relational integrity.
- **Weaviate, Qdrant, Chroma:** Same objection as Pinecone: a second data store to run, secure and back up.
