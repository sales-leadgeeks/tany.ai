# ADR-016: Interchangeable Embedding Models in a Fixed 1536 Dimensions

- **Status:** Accepted
- **Introduced in:** v2.0.0
- **Supersedes:** [ADR-010](010-openai-embeddings.md)

## Context

Personalization required OpenAI. Other providers return vectors of other lengths,
while `pgvector` columns have a fixed one. Similarity was also computed wrongly:
the score was `1 - (a <#> b)`, where `<#>` is the *negative* inner product. The
result was always above the threshold, so nothing was ever filtered out.

## Decision

- **Keep `vector(1536)`.** OpenAI and Gemini shorten their vectors to a requested
  length. Shorter vectors, such as the 768 dimensions of `embeddinggemma`, are
  filled up with zeros, which changes neither angles nor distances. Longer ones
  are refused with a clear message.
- **Normalize every vector** to length 1 and compare with cosine distance
  (`<=>`). The score is `1 - distance`: 1 for the same direction, 0 for unrelated.
- **Label vectors with their provider and model.** Vectors of different models
  cannot be compared, so a search only sees those of the selected model. After a
  switch the panel asks for a re-index; until then answers are not personalized,
  but never wrong. The re-index replaces the old vectors in one transaction.
- **No approximate index.** A knowledge base has some hundred rows at most. An
  exact scan takes well under a millisecond and never misses a match. The old
  IVFFlat index was built for a different distance and was never usable.

## Consequences

- **Positive:** Any of three providers works without a schema change, including a
  local model that keeps all text on the owner's machine.
- **Negative:** Short vectors take 6 kB per row regardless of their length, which
  does not matter at this size. Switching models costs one re-index.

## Migration path

- **More than about 10,000 rows:** add
  `CREATE INDEX ... USING hnsw (vector vector_cosine_ops)`.
- **A model that needs more than 1536 dimensions:** change the column type and
  `ai.EmbeddingDimensions` in one release and run a re-index. `pgvector` indexes
  `vector` columns up to 2,000 dimensions and `halfvec` up to 4,000.

## Alternatives Considered

- **One table per dimension:** more code and migrations for the same result.
- **A column without a fixed length:** cannot be indexed and hides mistakes.
