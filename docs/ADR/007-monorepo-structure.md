# ADR-007: Monorepo Structure

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

The frontend and backend share types (via TypeScript types mirroring Go structs), API contracts, and are always deployed together.

## Decision

Single Git repository with `backend/` and `frontend/` directories, orchestrated by a root `Makefile`. Shared CI pipeline in GitHub Actions.

## Consequences

- **Positive:** Atomic PRs across both stacks. Single CI pipeline ensures compatibility. Simpler development setup with `make dev`.
- **Negative:** No independent deployment versioning. CI runs both stacks even for single-stack changes (mitigated by GitHub Actions job dependencies).

## Alternatives Considered

- **Separate repositories:** Harder to keep API contracts in sync. Requires cross-repo PR coordination.
