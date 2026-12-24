# ADR-012: Background Jobs with Single-Instance Constraint

- **Status:** Superseded by [ADR-014](014-coordinated-background-jobs.md)
- **Introduced in:** v1.2.0

## Context

Embedding reindex and external content sync are long-running operations (seconds to minutes). They must not block API responses or run concurrently (mutual exclusion).

## Decision

- Async job manager using Go's concurrency primitives (goroutines, mutex).
- API returns `202 Accepted` with a `jobId`; clients poll `GET /api/admin/jobs/:id` for status.
- Only one reindex or sync job can run at a time per instance.

## Consequences

- **Positive:** Non-blocking API. Simple implementation without external job queue. Mutual exclusion prevents data corruption.
- **Negative:** No distributed job coordination — multi-instance deployments must route admin operations to a single instance or add a distributed coordinator. Jobs are lost on server crash (no persistence or retry queue).

## Alternatives Considered

- **RabbitMQ/Redis-based job queue (Asynq):** Persistent and distributable, but significant infrastructure overhead for infrequent operations.
- **Database-based job queue:** Simpler than external queue but adds polling complexity.
