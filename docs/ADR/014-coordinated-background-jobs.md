# ADR-014: Background Jobs Coordinated by PostgreSQL

- **Status:** Accepted
- **Introduced in:** v2.0.0

## Context

Sync, reindex and retention run for seconds to minutes. The first design
([ADR-012](012-in-process-background-jobs.md)) kept their state in the memory of
one process: two API instances could run the same job at once, another instance
could not report its status, and a restart forgot it.

## Decision

- Before a job starts, its instance takes a PostgreSQL **session-level advisory
  lock** on a connection of its own. Sync and reindex share one lock; retention
  has another. Whoever does not get the lock answers `409`.
- PostgreSQL releases the lock when the connection ends, so a crash cannot leave
  it behind. TCP keepalives detect a vanished machine within about a minute. A job
  that loses its connection is stopped.
- The `jobs` table records status, result and error, so every instance can answer
  `GET /api/admin/jobs/{id}`. A row that says "running" without a held lock belongs
  to a crashed instance and is reported as failed.
- Recurring work (`jobs.Manager.Every`) runs once per interval across all
  instances, based on the last successful row.
- The `external-sync` command uses the same lock.
- Jobs must be repeatable. An interrupted job is not resumed; it is started again
  by the admin or the schedule. A sync matches items by source and URL, and a
  reindex replaces all vectors in one transaction.
- On shutdown, running jobs get the shutdown timeout to finish.

## Consequences

- **Positive:** Any number of instances, no additional service, and an outcome that
  survives restarts.
- **Negative:** Each running job occupies one database connection.
- **Constraint:** Session-level locks need a real session. `POSTGRES_URL` must point
  to PostgreSQL itself or to a pooler in *session* mode. PgBouncer in transaction
  mode (port 6543 on Supabase) breaks the lock.

## Alternatives Considered

- **Redis locks and queues (Asynq):** Another service to run, for a handful of jobs
  a day, and locks that depend on clocks.
- **A queue in PostgreSQL (`SKIP LOCKED`):** Worth it for many independent jobs with
  retries. Here there are three kinds, and they must not run in parallel.
