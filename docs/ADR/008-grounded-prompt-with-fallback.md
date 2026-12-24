# ADR-008: Grounded Prompt with Deterministic Fallback

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

The AI chat must provide accurate information about the owner's services, pricing, and skills. Hallucination about business details would be harmful.

## Decision

- Build the entire system prompt from database content (knowledge base aggregator output).
- Bound input questions to 2,000 runes and the whole prompt to a fixed maximum.
- Provide a deterministic fallback (`SummarizeForHuman`) that generates a structured text response from the knowledge base when the AI provider is unavailable.

## Consequences

- **Positive:** Zero hallucination about services, pricing, or skills — all data comes from the database. Graceful degradation when AI APIs are down.
- **Negative:** Limits the AI's conversational freedom. Prompt construction logic grows with each new data type.
