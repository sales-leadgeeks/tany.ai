# ADR-010: OpenAI Embeddings for Personalization

- **Status:** Superseded by [ADR-016](016-embedding-dimensions.md)
- **Introduced in:** v1.3.0

## Context

The AI chat should match the owner's writing style and tone, providing a personalized experience that goes beyond factual responses.

## Decision

- Use OpenAI `text-embedding-3-large` (1536 dimensions) to generate embeddings for profile, services, projects, and external content.
- Store embeddings in PostgreSQL via `pgvector` with IVFFlat index for cosine similarity search.
- Augment the chat prompt with personalization instructions derived from vector search results, weighted by a configurable `PERSONALIZATION_WEIGHT` (0.0–1.0).

## Consequences

- **Positive:** High-quality semantic embeddings capture nuanced writing style. Configurable weight allows tuning persona intensity. Atomic reindex prevents data loss on failure.
- **Negative:** Requires OpenAI API key with per-token costs during reindexing. Fixed 1536 dimensions means schema migration if switching to a different model.

## Alternatives Considered

- **Local models (BGE, MiniLM):** Cheaper and private, but lower semantic quality and requires GPU/compute resources.
- **Google Gemini Embeddings:** Would reduce vendor dependency but was not available at the time of implementation.
