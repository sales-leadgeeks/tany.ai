# ADR-004: JWT with BFF Pattern for Authentication

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

The admin panel behaves like a Single Page Application and needs secure authentication. Storing JWT tokens in browser `localStorage` is vulnerable to XSS.

## Decision

- Short-lived JWT access tokens (15 minutes) stored in HttpOnly cookies.
- Long-lived refresh tokens (7 days) stored as SHA-256 hashes in the database, delivered in a Secure HttpOnly cookie.
- The Next.js server is the Backend-For-Frontend: Server Actions and middleware call the API's login, refresh and logout endpoints and set the cookies, so tokens never reach client JavaScript.

## Consequences

- **Positive:** Access tokens are never exposed to client-side JavaScript, eliminating XSS token theft. Refresh token rotation prevents replay attacks.
- **Negative:** Token refresh logic in middleware adds complexity, and `JWT_SECRET` must be shared between frontend and backend.
- **Risk:** Refresh tokens can be revoked in the database, but a stolen access token stays valid until it expires (15 minutes by default).

## Alternatives Considered

- **Server-side sessions in Redis:** Immediate revocation, but another service to run.
- **Auth0, Clerk or NextAuth.js:** An external dependency for a single admin account.
