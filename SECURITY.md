# Security

## Reporting a vulnerability

Do not open a public issue. Use **Security → Report a vulnerability** on the
GitHub repository (private vulnerability reporting). Include the affected
version or commit, steps to reproduce and the impact you expect.

Only the latest release on `main` receives security fixes.
[`docs/SECURITY-REVIEW.md`](docs/SECURITY-REVIEW.md) lists what the last review
checked, fixed and left open.

## Access rules

| Route group | Anonymous visitor | Admin |
|---|---|---|
| `GET /livez`, `/readyz`, `/healthz` | Yes | Yes |
| `GET /metrics` | No. Needs `METRICS_TOKEN`; `404` while that is not set | No |
| `GET /api/v1/knowledge-base` | Yes, rate limited | Yes |
| `POST /api/v1/chat`, `/api/v1/chat/stream` | Yes, rate limited | Yes |
| `/api/v1/chats`, `/api/v1/chats/{id}` | Only conversations of the caller's visitor token; anything else is `404` | Same. The admin reads every conversation through `/api/admin/chats` |
| `POST /api/v1/leads` | Yes, rate limited | Yes |
| `/api/auth/login`, `/refresh`, `/logout` | Yes; login is rate limited | Yes |
| `/api/auth/logout-all`, `/api/auth/password` | No (`401`) | Yes, for the own account |
| `/api/admin/*` | No (`401`) | Yes. A valid token without the role `admin` or `tenant_admin` gets `403` |
| `/api/admin/ai/*`, `/api/admin/tenants*` | No (`401`) | Only the role `admin`, because it concerns the whole installation |

With several owners in one installation, an admin sees and changes only the data of
their own tenant, and a record of another one is `404`. The tenant comes from the account,
never from the request. [ADR-019](docs/ADR/019-multi-tenancy.md) describes how that is tested.

The rules are enforced in `backend/internal/server/server.go` by the `Authn`,
`AuthzAdmin` and `AuthzInstallation` middleware. `proxy.ts` in the frontend also checks the token, but only
to redirect early; the API is the boundary.

## Authentication

- Passwords are hashed with bcrypt (cost 12). A new password needs at least 12
  characters and must not contain common words or the account name. There are no
  composition rules.
- Login takes the same time and gives the same answer for unknown accounts.
- After five wrong passwords in a row an account is locked for 30 seconds, and
  twice as long after each further one, up to 15 minutes. The count is in the
  database, so it holds across addresses and API instances. Anyone can trigger a
  lock on a known address, which is why it is short; an admin who is already
  signed in is not affected.
- Access tokens are HS256 JWTs valid for 15 minutes by default. Every request
  also checks the account's session version, so they can be revoked at once.
- Refresh tokens are random, valid for 7 days by default, stored as SHA-256
  hashes and replaced on every use. Using a replaced token again after 30 seconds
  ends the whole session: somebody has a copy. A session lasts 30 days at most.
- Changing the password, or **Keluar dari semua perangkat** in the admin
  settings, ends every session.
- Both tokens live in `HttpOnly`, `SameSite=Lax` cookies and never reach client
  JavaScript. They are `Secure` in production. The refresh cookie has the
  `__Host-` prefix, so no other subdomain can set it.

Failed logins, locks, reused tokens, password changes and "log out everywhere"
are logged as `security_event`, without the address or password that was typed.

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
| `METRICS_TOKEN` | API and Prometheus | Replace it in both. It gives access to numbers, not to content |
| `ADMIN_BOOTSTRAP_PASSWORD` | First seed only | Change the admin password |

Secrets come only from environment variables. `.env` files are git-ignored, and
the example files contain placeholders.

## Other controls

- **SSRF:** The external sync fetches only HTTPS URLs on allowlisted domains
  that resolve to public addresses, and re-checks every redirect.
- **Uploads:** Admin only, with size and pixel limits. The type comes from the
  content, the image has to decode, and the stored name is random. SVG is
  rejected by default; when enabled, it is rebuilt from an allowlist of elements.
- **Browser:** Nonce-based Content Security Policy, HSTS, no framing.
- **CORS:** Exact origins from `FRONTEND_ORIGIN` and the domains of the tenants, without credentials and without
  the `Authorization` header, so browsers cannot call the admin API.
- **Abuse:** Chat is limited per address and per visitor, questions to 2,000
  characters, and the prompt to a fixed size. See
  [ADR-011](docs/ADR/011-application-rate-limiting.md).
- **Client addresses:** `X-Forwarded-For` counts only when it comes from a network
  in `TRUSTED_PROXIES`, so it cannot be used to avoid a rate limit.
- **Visitor data:** See [`docs/DATA-PRIVACY.md`](docs/DATA-PRIVACY.md).
