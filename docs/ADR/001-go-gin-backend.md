# ADR-001: Go + Gin for Backend

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

The project requires a performant, strongly typed backend capable of serving a REST API and handling background jobs (embedding reindex, external content sync) efficiently.

## Decision

Use Go (1.27 since v2.0.0) with the Gin web framework, sqlx for database access, and the standard library for concurrency.

## Consequences

- **Positive:** Strong type safety catches bugs at compile time. Goroutines provide excellent concurrency for background jobs. Low memory footprint and fast startup. Single binary deployment.
- **Negative:** Smaller ecosystem than Node.js for web-specific middleware. More boilerplate for JSON handling compared to dynamic languages.

## Alternatives Considered

- **Node.js + Express/NestJS:** Larger ecosystem, but worse concurrency model for background jobs and higher memory usage.
- **Rust + Axum:** Comparable performance, slower to iterate for one developer.
- **Python + FastAPI:** Good AI ecosystem, but slower runtime performance and GIL limitations.
