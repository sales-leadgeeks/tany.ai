# Security review for v2.0.0

A review of the code against OWASP ASVS 5.0, level 2, done on 2026-12-24 for the
v2.0.0 release. It covers the API, the web server and the build. It is a review
by the developer, not an independent penetration test, and says nothing about a
particular deployment. The code for several sites was reviewed a second time on
2026-12-25, which led to findings 22 and 23.

[`SECURITY.md`](../SECURITY.md) describes how the controls work today. This page
records what was checked, what was wrong and what is still open.

## Findings that were fixed

| # | Severity | Finding | Fix | Regression test |
|---|---|---|---|---|
| 1 | High | Anyone who knew a conversation ID could read, rename and delete it | Conversations belong to a random visitor token ([ADR-013](ADR/013-visitor-owned-conversations.md)) | `session_repo_test.go`, `chat.spec.ts` |
| 2 | High | A `"use server"` file exposed helpers that return the HttpOnly access token to browser code | The admin client is server-only | `frontend/tests/server-actions.test.ts` |
| 3 | High | Go 1.24, Next.js, zod and sharp had known vulnerabilities, some reachable | Upgraded; `govulncheck` and `npm audit` are CI gates | CI |
| 4 | High | Server Actions built their own URL from the `Host` header, which the client controls (SSRF) | They call the configured API address | None: the code that read the header is gone |
| 5 | Medium | Reusing a stolen refresh token was only refused; the thief's session went on | Reuse ends the whole session | `user_repo_test.go` |
| 6 | Medium | Password guessing was limited per address only, and not at all across addresses | Lock per account with growing waits | `login_throttle_repo_test.go` |
| 7 | Medium | There was no way to end stolen sessions or change a password | "Log out everywhere" and password change; both also invalidate access tokens | `auth_handler_test.go`, `admin-smoke.spec.ts` |
| 8 | Medium | Unrecognized upload content was stored under the type the client claimed | The type comes from the content and the image must decode | `uploads_test.go` |
| 9 | Medium | The SVG cleaner removed known-bad elements only | Rebuilt from an allowlist; still off by default | `uploads_test.go` |
| 10 | Medium | Links accepted any scheme, including `javascript:` | Only `http` and `https`, in the API and in the forms | `request_test.go`, `validators.test.ts` |
| 11 | Medium | The login page allowed inline scripts in its CSP | A strict nonce policy on every page | `release-ready.spec.ts` |
| 12 | Medium | Behind a proxy all visitors shared one rate limit, so one could block the others | `TRUSTED_PROXIES`; limits per visitor as well | `ratelimit_test.go` |
| 13 | Medium | Raw client addresses were stored and logged | Removed; hashed or shortened | `mask_ip_test.go` |
| 14 | Low | JWT validation accepted any HMAC algorithm and tokens without an expiry | HS256 and an expiry are required | `jwt_test.go` |
| 15 | Low | The refresh cookie looked like it had the `__Host-` prefix but did not | Renamed to `__Host-refresh` | `auth_handler_test.go` |
| 16 | Low | CORS allowed credentials, and localhost in production | Neither | `cors_test.go`, `network_test.go` |
| 17 | Low | The content sync followed unlimited redirects and nested sitemaps, any port, and missed some reserved address ranges | Limits and a complete list | `safety_test.go` |
| 18 | Low | Bodies, lists and page numbers had no upper bound; a client could create a second profile | One validator with limits for every handler | `request_test.go`, `content_test.go` |
| 19 | Low | CSV exports could contain spreadsheet formulas | Such cells are escaped | `csvexport_test.go` |
| 20 | Low | Client-supplied request IDs, user agents and source names were stored unchecked | Restricted characters and length | `request_id_test.go`, `chat_handler_test.go` |
| 21 | High | On a slow connection, submitting the login or contact form before the scripts had loaded put the password or message into the address, and so into histories and access logs | The login form posts to a Server Action, other forms use `method="post"` and stay locked until they work | `slow-network.spec.ts`, `forms.test.ts` |
| 22 | High | With several sites, one admin's saves could use up the rate limit of all of them and take every site down | The limit counts per site, and is ten times higher | `isolation_test.go` |
| 23 | High | A deleted site stayed public, with the profile of its owner, as long as the web server had a copy | Deleting expires the copies; none lives longer than an hour | `sites.spec.ts`, `knowledge.test.ts` |

## Checked, by ASVS chapter

| Chapter | Result |
|---|---|
| V1 Encoding | SQL uses parameters everywhere; sort columns come from a fixed list. React escapes output. The only raw HTML is JSON-LD with `<` escaped. Assistant answers become React elements, never HTML |
| V2 Validation | Every body goes through `httpapi.BindJSON`; limits are enforced by the API, not only by the forms |
| V3 Web frontend | Nonce CSP with `strict-dynamic`, no framing, `nosniff`, HSTS, COOP. `style-src` allows inline styles: React sets style attributes |
| V4 API | JSON only (`415` otherwise), wrong methods get `405`, responses are `no-store` unless meant to be cached. A test compares the routes with OpenAPI |
| V5 Files | See findings 8 and 9. Random names, storage on another origin |
| V6 Authentication | bcrypt, 12 characters or more, word list, lock per account, same answer for unknown accounts. **No second factor**, see below |
| V7 Sessions | Rotation with reuse detection, 30-day limit, immediate revocation. Sessions cannot be listed one by one |
| V8 Authorization | A test calls every route without a token and with a non-admin account; public routes are an explicit list in that test |
| V9 Tokens | Pinned algorithm, short lifetime, session version checked in the database |
| V11 Cryptography | Standard library and `x/crypto` only; secrets from `crypto/rand`; stored tokens are hashes, client addresses HMACs |
| V12 Communication | HTTPS redirect and HSTS. TLS itself, and `sslmode=require` for the database, are up to the deployment |
| V13 Configuration | Secrets only from the environment; the public example `JWT_SECRET` is refused in production; invalid settings stop the start |
| V14 Data protection | [`DATA-PRIVACY.md`](DATA-PRIVACY.md) covers storage, retention and deletion |
| V15 Dependencies and concurrency | Vulnerability scans and the race detector in CI |
| V16 Logging | `security_event` for sign-in problems; no passwords, tokens, addresses or chat text in logs. Errors never show internals to clients |

V10 (OAuth) and V17 (WebRTC) do not apply.

## AI-specific risks

| Risk | Handling |
|---|---|
| Prompt injection by a visitor | The model has no tools and sees only public data and the visitor's own conversation. The worst case is a wrong or odd answer, which the site labels as AI-generated |
| Prompt injection through synced pages | Allowlisted domains, plain text, limited length; the admin can hide an item |
| Harmful output | Safe Markdown subset, links limited to `http`, `https`, `mailto` and `tel`, no images |
| Cost | Limits per address and visitor, parallel answers, question length, prompt size and output tokens |

## Open points

| Point | Why it is open | Mitigation until then |
|---|---|---|
| No second factor for admins (ASVS 6.3.3) | A product decision with its own recovery process; listed in the [roadmap](../ROADMAP.md) | Long passwords, account lock, reuse detection, alerts on `security_event` |
| Sessions cannot be viewed individually (ASVS 7.5.2) | Each site has few admins, and "log out everywhere" covers the emergency | Use "log out everywhere" |
| The role in an access token is trusted until it expires | Roles change rarely | End the user's sessions after changing a role |
| `style-src 'unsafe-inline'` | Needed for style attributes | Scripts cannot run inline |
| Chat text is stored as typed | Removing personal data reliably from free text is not possible | Retention, deletion by visitor and admin |
