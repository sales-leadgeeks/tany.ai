# Security

## Reporting a vulnerability

Do not open a public issue. Use **Security → Report a vulnerability** on the
GitHub repository (private vulnerability reporting). Include the affected
version or commit, steps to reproduce and the impact you expect.

Only the latest release on `main` receives security fixes.

## Access rules

| Route group | Anonymous visitor | Admin |
|---|---|---|
| `GET /livez`, `/readyz`, `/healthz` | Yes | Yes |
| `GET /api/v1/knowledge-base` | Yes, rate limited | Yes |
| `POST /api/v1/chat`, `/api/v1/chat/stream` | Yes, rate limited | Yes |
| `/api/v1/chats`, `/api/v1/chats/{id}` | Only conversations of the caller's visitor token; anything else is `404` | Same. The admin reads every conversation through `/api/admin/chats` |
| `POST /api/v1/leads` | Yes, rate limited | Yes |
| `/api/auth/*` | Yes; login is rate limited | Yes |
| `/api/admin/*` | No (`401`) | Yes. A valid token without the `admin` role gets `403` |

The rules are enforced in `backend/internal/server/server.go` by the `Authn` and
`AuthzAdmin` middleware. The Next.js middleware also checks the token, but only
to redirect early; the API is the boundary.

## Authentication

- Passwords are hashed with bcrypt (cost 12). Login takes the same time for
  unknown accounts.
- Access tokens are HS256 JWTs valid for 15 minutes by default.
- Refresh tokens are random, valid for 7 days by default, stored as SHA-256
  hashes and replaced on every use.
- Both live in `HttpOnly`, `SameSite=Lax` cookies, and never reach client
  JavaScript. They are `Secure` in production.

[ADR-004](docs/ADR/004-jwt-bff-auth.md) explains the design and its limits.

## Visitor conversations

Visitors have no account. Their browser generates a random token and sends it as
`X-Visitor-Token`; the server stores its SHA-256 hash as the owner of each
conversation. Conversations created before this existed have no owner and are
claimed by the first browser that presents both the conversation ID and a token.

## Secrets

| Secret | Used by | After a leak |
|---|---|---|
| `JWT_SECRET` | API and Next.js server | Replace it in both and redeploy both. Every session ends |
| `POSTGRES_URL` | API, migrations, backups, sync workflow | Change the database password and update every consumer |
| `SUPABASE_SERVICE_ROLE` or `AWS_*` | API | Rotate at the provider, update, redeploy the API |
| AI provider keys | API | Revoke at the provider, update, redeploy the API |
| `ADMIN_BOOTSTRAP_PASSWORD` | First seed only | Change the admin password |

Secrets come only from environment variables. `.env` files are git-ignored, and
the example files contain placeholders.

## Other controls

- **SSRF:** The external sync fetches only HTTPS URLs on allowlisted domains
  that resolve to public addresses, and re-checks every redirect.
- **Uploads:** Admin only; size limit, type detected from content, SVG rejected
  by default.
- **Browser:** Nonce-based Content Security Policy, HSTS, no framing.
- **CORS:** Exact origins from `FRONTEND_ORIGIN`.
- **Client addresses:** `X-Forwarded-For` is ignored, so it cannot be used to
  avoid a rate limit.
- **Visitor data:** See [`docs/DATA-PRIVACY.md`](docs/DATA-PRIVACY.md).
