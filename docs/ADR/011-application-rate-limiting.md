# ADR-011: Rate Limiting at Application Level

- **Status:** Accepted
- **Introduced in:** v1.0.0, extended in v2.0.0

## Context

Login, chat, knowledge base, contact and upload endpoints need protection against
abuse. Chat also costs money per request. The API may run as several instances,
and it is often behind a proxy whose address is the only one it sees.

## Decision

- `internal/ratelimit` implements GCRA, which behaves like a token bucket and
  needs a single timestamp per client.
- The counters live behind a `Store` interface: in memory by default, or in an
  unlogged PostgreSQL table with `RATE_LIMIT_STORE=postgres`, which all instances
  share.
- Clients are limited per address (an IPv6 `/64` counts as one), chat also per
  visitor token, and login per account and address. A database-backed lock per
  account comes on top of that ([SECURITY.md](../../SECURITY.md)).
- Keys are HMACs, so neither the memory nor the table reveals an address.
- `X-Forwarded-For` counts only when it comes from `TRUSTED_PROXIES`.
- A bounded number of answers is generated at a time (`CHAT_MAX_CONCURRENT`);
  further questions get `503` at once.
- If the store fails, requests are allowed and the failure is logged.

**Amendment (v2.0.0).** The knowledge base allows 300 requests in 5 minutes instead of
30, and counts per site. The web server asks for it after every change in the admin
panel. With the old limit, an owner who changed 30 things in a row got an error page
instead of their site, and with several sites one of them could cause that for all.

## Consequences

- **Positive:** No extra service to run, for one instance or many. Limits are
  configurable, and refusals carry `Retry-After`.
- **Negative:** With the memory store the effective limit grows with the number of
  instances, and a restart resets it. The PostgreSQL store costs one write per
  limited request (about a millisecond).
- **Risk:** A wrong `TRUSTED_PROXIES` either puts all visitors under one limit
  (too narrow) or lets them forge their address (too wide).

## Alternatives Considered

- **Redis:** Faster than PostgreSQL, but another service for a load that
  PostgreSQL handles easily. It can be added as a third `Store`.
- **Rate limiting at the edge:** Useful in addition, but not available on every
  target platform, and it knows nothing about accounts or visitor tokens.
