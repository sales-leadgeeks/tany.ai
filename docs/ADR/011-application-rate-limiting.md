# ADR-011: Rate Limiting at Application Level

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

Login, chat, knowledge base, and upload endpoints need protection against abuse and brute-force attacks.

## Decision

Implement token bucket rate limiting per client IP using Go's `golang.org/x/time/rate` package. Apply different limits to different endpoint groups (login: 5/min, chat: 30/5min, upload: 10/min).

## Consequences

- **Positive:** Simple, zero-dependency implementation. Effective per-IP protection. Configurable via environment variables.
- **Negative:** Does not trust `X-Forwarded-For` by default — Gin trusted proxies are disabled to prevent header spoofing. Production deployments behind a reverse proxy need explicit trusted proxy CIDR configuration. In-memory state means rate limits reset on server restart.

## Alternatives Considered

- **Redis-based rate limiting:** Persistent across restarts and instances, but adds infrastructure dependency.
- **API Gateway rate limiting:** Offloads to infrastructure layer but adds deployment complexity.
