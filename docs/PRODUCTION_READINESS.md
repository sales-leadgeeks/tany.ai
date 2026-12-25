# Production-readiness ledger

Single source of truth for the v2.0.0 run described in
[`docs/agent/PRODUCTION_READINESS_PROMPT.md`](agent/PRODUCTION_READINESS_PROMPT.md).
Decisions are in [`DECISIONS.md`](DECISIONS.md); anything that needs a human is in
[`BLOCKERS.md`](BLOCKERS.md).

Every item also has to pass the quality gates in section 3 of the brief. The
text after each title is the acceptance criterion. Items marked **(found)** were
not in the brief; they are defects discovered during the run.

## Status

Every item is done. What needs a person is in [`BLOCKERS.md`](BLOCKERS.md); the result
is described in [`RELEASE-v2.0.0.md`](RELEASE-v2.0.0.md).

## Phase 0: Green baseline

- [x] P0-01: Lockfile in sync — `npm ci` succeeds from a clean checkout.
- [x] P0-02: Test files type-check — `npx tsc --noEmit` reports 0 errors; `ActionResult` is narrowed with type guards.
- [x] P0-03: Reliable type-check — stale `.next` route types cannot break `tsc`.
- [x] P0-04: CI updated — Node 22, pgvector service, migrations, tsc, `-race`, govulncheck, npm audit, cached browsers, e2e.
- [x] P0-05: Playwright suite passes — the mock backend covers every route the UI calls; no spec is silently skipped.
- [x] P0-06 **(found)**: gofmt clean — four test files fail the existing CI format check.
- [x] P0-07 **(found)**: Dependencies patched — Go 1.24 is end-of-life with reachable CVEs; Next.js, zod and sharp have critical/high advisories.
- [x] P0-08 **(found)**: Login works without a TLS proxy — server actions loop back through the Host header, and `npm run start` redirects localhost to HTTPS.

## Phase 1: Documentation truth

- [x] P1-01: OpenAPI covers chat stream and sessions — every registered route is in `docs/openapi.yaml`, enforced by a test.
- [x] P1-02: PII claim is true — PRD wording matches behaviour; `docs/DATA-PRIVACY.md` lists PII, storage, retention and deletion.
- [x] P1-03: `docs/DATA-MODEL.md` — every table with purpose, owner, relationships and PII columns.
- [x] P1-04: One ADR set — `docs/ADRs.md` merged into `docs/ADR/` with unique numbers and an index.
- [x] P1-05: One PRD — `PRD.md` and `docs/PRD.md` merged.
- [x] P1-06: Rollback documented — `docs/DEPLOYMENT.md` covers app rollback and down-migrations, tested commands only.
- [x] P1-07: `SECURITY.md` — auth model, secrets, session scoping, authorization table, vulnerability reporting.
- [x] P1-08: CHANGELOG and ROADMAP refreshed — v1.4 and v1.5 work recorded, SSE and sessions ticked.
- [x] P1-09: Citation artifacts removed — no `【F:` markers left in the repo.
- [x] P1-10: AGENTS.md accurate — mock path, versions and commands are correct.
- [x] P1-11: No broken links — a link check over every Markdown file passes in CI.

## Phase 2: UX completion

- [x] P2-01: One admin header — title stated once, subtitle on every page.
- [x] P2-02: Consistent buttons, links and toggles across admin pages.
- [x] P2-03: Consistent Indonesian copy in admin and public UI.
- [x] P2-04: Status colours meet WCAG AA in both themes.
- [x] P2-05: Login — "please log in" notice, safe `?next=` return, show-password toggle.
- [x] P2-06: Unsaved-changes guard and sticky save bar on long forms.
- [x] P2-07: Every form validates and shows field-level errors, including backend errors.
- [x] P2-08: Chat renders a safe Markdown subset; no raw HTML.
- [x] P2-09: Chat typing/streaming indicator, retry and copy buttons.
- [x] P2-10: Chat answers use the whole knowledge base — a regression test asserts the prompt contains every active service.
- [x] P2-11 **(found)**: Chat sessions work — message JSON matches the contract, restored chats include answers, unknown `chatId` does not return 500.
- [x] P2-12: Search and filter on admin lists; pagination on analytics logs, leads and external items.
- [x] P2-13: Leads and chat logs exportable as CSV, safe against formula injection.
- [x] P2-14: `loading.tsx` skeletons for Server Component pages.
- [x] P2-15: `error.tsx` boundaries per route segment.
- [x] P2-16: Analytics page explains when analytics is disabled and how to enable it.
- [x] P2-17: Public footer and clear contact CTAs.
- [x] P2-18: SEO baseline — metadata, OG image, sitemap, robots, JSON-LD.
- [x] P2-19: Scroll-reveal content visible without JavaScript and with reduced motion.
- [x] P2-20: Placeholder profile and broken avatar handled gracefully.

## Phase 3: Security and reliability

- [x] P3-01: ASVS L2-style review recorded in `docs/SECURITY-REVIEW.md`; findings fixed.
- [x] P3-02: Refresh-token rotation with reuse detection.
- [x] P3-03: Logout everywhere.
- [x] P3-04: Admin password change with current-password confirmation.
- [x] P3-05: Login brute-force protection (lockout or backoff per account).
- [x] P3-06: Every backend handler validates its input.
- [x] P3-07: Uploads enforce type and size by sniffing content; SVG off unless sanitized.
- [x] P3-08: API security headers and strict CORS from config.
- [x] P3-09: `govulncheck` and `npm audit` clean and enforced as gates.
- [x] P3-10: Chat abuse protection — per-session and per-client limits without raw IPs, input and context caps.
- [x] P3-11: Context timeouts everywhere; graceful shutdown drains SSE streams and jobs.
- [x] P3-12: Idempotent jobs that survive a restart of the job manager.
- [x] P3-13: Data retention job for chat history and analytics, configurable and documented.
- [x] P3-14 **(found)**: Chat sessions have a real per-visitor owner; list, read, rename and delete are scoped to it.
- [x] P3-15: Production CSP — strict on every page, no `unsafe-inline` scripts on login.

## Phase 4: AI platform

- [x] P4-01: Provider abstraction for chat — Gemini, OpenAI, Anthropic, Ollama, all streaming with the same `StreamChunk` semantics.
- [x] P4-02: Provider abstraction for embeddings — OpenAI, Gemini, Ollama.
- [x] P4-03: Fallback chain — next provider on failure or timeout; the answering provider is recorded.
- [x] P4-04: Admin "AI Settings" page — provider/model per task, temperature, max tokens, test prompt, configured-provider status.
- [x] P4-05: Usage and cost tracking — tokens per call, cost from a config price table, shown per provider and day.
- [x] P4-06: Context-window management — token budget, history truncation, maximum-context guard.
- [x] P4-07: Embedding dimension policy — documented, with a per-provider re-index path.
- [x] P4-08: Offline evaluation harness in CI, optionally against real providers.
- [x] P4-09 **(found)**: Embedding similarity is computed correctly — `<#>` with `1 - x` never filters by score, and the index uses the wrong operator class.

## Phase 5: Internationalization

- [x] P5-01: i18n framework with `id` default and `en`; all UI strings in message files.
- [x] P5-02: Locale-aware dates, numbers and currency.
- [x] P5-03: The assistant answers in the visitor's language.
- [x] P5-04: Language switcher on the public site and in admin; `hreflang` and localized metadata.

## Phase 6: Observability and operations

- [x] P6-01: Structured JSON logs, request IDs from server actions to backend, PII redacted.
- [x] P6-02: Prometheus `/metrics`, protected by config.
- [x] P6-03: OpenTelemetry tracing, off by default, OTLP from env.
- [x] P6-04: Readiness covers DB, storage and AI provider with caching.
- [x] P6-05: Hardened Dockerfiles — multi-stage, non-root, slim, healthcheck.
- [x] P6-06: Production compose and deployment manifests (Vercel, container host).
- [x] P6-07: Backup and restore scripts validated with a restore drill.
- [x] P6-08: `docs/RUNBOOKS.md` — incidents, key rotation, migration rollback.
- [x] P6-09: CD workflow after CI on `main`; skips cleanly without secrets.
- [x] P6-10 **(found)**: Forms never put their values into the address, and input typed before the scripts have loaded is not lost.

## Phase 7: Scale

- [x] P7-01: Jobs coordinated by Postgres advisory locks; no job runs twice across replicas. ADR.
- [x] P7-02: Distributed rate limiting with an in-memory fallback.
- [x] P7-03: Stateless backend verified; horizontal scaling documented.
- [x] P7-04: CDN-friendly caching — `Cache-Control`, ETags, immutable assets.
- [x] P7-05: API versioning policy with deprecation headers. ADR.
- [x] P7-06: Multi-tenancy — tenant-scoped data and queries, isolation tests, tenant admin role, zero-config single-tenant default.
- [x] P7-07 **(found)**: Sites do not share a rate limit, a deleted site is gone from the web server too, and jobs of many tenants leave connections for requests.

## Phase 8: Performance, accessibility, quality

- [x] P8-01: Lighthouse thresholds met on `/` (mobile) and admin accessibility ≥ 95, scripted.
- [x] P8-02: axe-core on every route with 0 serious or critical violations; keyboard navigation and visible focus.
- [x] P8-03: Bundle analysis; recharts and dnd-kit code-split; images and fonts optimized.
- [x] P8-04: Indexes for hot queries verified with EXPLAIN; no N+1 queries.
- [x] P8-05: Coverage ≥ 80% backend logic packages and ≥ 70% frontend lines, enforced in CI.
- [x] P8-06: Load-test script for chat and KB with documented results.
- [x] P8-07 **(found)**: A synchronized project does not take the public page down; lists in the knowledge base are never null.

## Phase 9: Release

- [x] P9-01: Every doc matches the code; CHANGELOG entry for v2.0.0.
- [x] P9-02: Full gate suite, fresh-clone bootstrap from README only, final visual pass in 3 variants.
- [x] P9-03: `docs/RELEASE-v2.0.0.md`.
- [x] P9-05 **(found)**: A backup can be restored with newer tools than the server; CI on `main` is green.
- [x] P9-06 **(found)**: The update test does not depend on luck, and no request waits longer than about a second during an update.
- [x] P9-07 **(found)**: Unit tests of the admin forms pass on a machine that is much slower.
- [x] P9-04 **(found)**: Forms keep their spacing and table buttons stay on one line.

## Log

One line per completed item: date, commit, how it was verified.
- 2026-12-24 P0-01 (e036aab): npm ci from a removed node_modules
- 2026-12-24 P0-02 (e036aab): tsc --noEmit with 0 errors
- 2026-12-24 P0-03 (e036aab): npm run typecheck clears and regenerates .next types
- 2026-12-24 P0-04 (ccec271): scripts/verify.sh runs the same steps locally
- 2026-12-24 P0-05 (c29aad5): 18 Playwright tests, none skipped
- 2026-12-24 P0-06 (cf0f4bb): gofmt -l prints nothing
- 2026-12-24 P0-07 (cf0f4bb,e036aab): govulncheck and npm audit report 0 vulnerabilities
- 2026-12-24 P0-08 (6f8b545): e2e signs in through the form over plain HTTP
- 2026-12-24 P1-01 (0b9fc02): TestOpenAPIMatchesRoutes compares spec and registered routes
- 2026-12-24 P1-02 (0b9fc02): retention tests on Postgres; no IP in analytics or logs
- 2026-12-24 P1-03 (0b9fc02): tables checked against the migrations
- 2026-12-24 P1-04 (c03caa6): 12 records with unique numbers and an index
- 2026-12-24 P1-05 (c03caa6): docs/PRD.md is the only PRD
- 2026-12-24 P1-06 (c03caa6): ran migrate-down, backup, createdb and pg_restore locally
- 2026-12-24 P1-07 (c03caa6): access table checked against server.go
- 2026-12-24 P1-08 (c03caa6): rewritten from git history
- 2026-12-24 P1-09 (c03caa6): grep finds no markers
- 2026-12-24 P1-10 (c03caa6): paths and commands checked
- 2026-12-24 P1-11 (e0e46d7): scripts/check-doc-links.py: 0 broken links
- 2026-12-24 P3-13 (0b9fc02): four retention tests on Postgres
- 2026-12-24 P2-10 (9a79ee9): TestChatPromptContainsEveryActiveService and prompt builder tests
- 2026-12-24 P3-14 (9a79ee9): TestVisitorsSeeOnlyTheirOwnConversations on Postgres
- 2026-12-24 P2-01 (77f1b83): e2e asserts exactly one h1 on every admin page; screenshots at 1440px and 390px
- 2026-12-24 P2-02 (77f1b83): shared Button, Switch and Field components on every page; axe and screenshots in both themes
- 2026-12-24 P2-03 (77f1b83): copy reviewed page by page; API messages translated in lib/api-messages.ts
- 2026-12-24 P2-04 (77f1b83): axe finds no contrast problem on any route in four variants
- 2026-12-24 P2-05 (77f1b83): e2e: next is restored, an external next is ignored, the password can be shown
- 2026-12-24 P2-06 (77f1b83): e2e: dismissing the prompt keeps the page and the input
- 2026-12-24 P2-07 (77f1b83): e2e and unit tests for Zod errors and for errors returned by the API
- 2026-12-24 P2-08 (77f1b83): unit tests including HTML and javascript: URLs; e2e checks rendered bold text and lists
- 2026-12-24 P2-09 (77f1b83): unit tests and e2e with a slow and a failing stream
- 2026-12-24 P2-11 (77f1b83): e2e: restored with the answers, invisible to another visitor, deleted
- 2026-12-24 P2-12 (77f1b83): e2e: skill search, lead search and pages; unit tests for the rest
- 2026-12-24 P2-13 (77f1b83): e2e downloads the filtered CSV; formula escaping tested in internal/csvexport
- 2026-12-24 P2-14 (77f1b83): build and visual check
- 2026-12-24 P2-15 (77f1b83): production build with the API stopped: status 500, error page, and the retry button recovers
- 2026-12-24 P2-16 (77f1b83): e2e with analytics switched off
- 2026-12-24 P2-17 (77f1b83): e2e: form to admin lead
- 2026-12-24 P2-18 (77f1b83): e2e: title, description, canonical link, JSON-LD, share image, robots, sitemap
- 2026-12-24 P2-19 (77f1b83): e2e with JavaScript disabled and with reduced motion
- 2026-12-24 P2-20 (77f1b83): AvatarImage unit test; the seed no longer has dead image URLs
- 2026-12-24 P3-02 (514b7cd): integration tests on PostgreSQL for rotation, parallel requests, reuse and the session limit; real browser run with 1-minute tokens
- 2026-12-24 P3-03 (514b7cd): handler tests; e2e: a second device lands on the login form
- 2026-12-24 P3-04 (024113c): handler tests and e2e with wrong, weak and valid passwords
- 2026-12-24 P3-05 (514b7cd): integration tests for lock, back-off, cap, reset and 40 parallel attempts
- 2026-12-24 P3-06 (9ba992a): table tests for the binder; integration tests for every content endpoint
- 2026-12-24 P3-07 (8690eaa): unit tests with disguised, truncated and oversized images and 14 SVG attacks
- 2026-12-24 P3-01 (ee40f59): docs/SECURITY-REVIEW.md with 20 fixed findings, each with its test, and the open points
- 2026-12-24 P3-08 (029b52a): cors, security header and configuration tests
- 2026-12-24 P3-09 (029b52a): govulncheck and npm audit run in CI and verify.sh; both clean
- 2026-12-24 P3-10 (029b52a): limiter tests on both stores, trusted-proxy tests, visitor limit and parallel answers
- 2026-12-24 P3-11 (7715695): tests stop a real server during a stream and a job; provider timeout test
- 2026-12-24 P3-12 (7715695): tests with several instances on one database, crash, panic and cancellation
- 2026-12-24 P3-15 (ee40f59): e2e: nonce and strict-dynamic on the login page, no unsafe source; every e2e page fails on CSP errors
- 2026-12-24 P7-01 (7715695): same tests; ADR-014
- 2026-12-24 P7-02 (029b52a): limiter tests on PostgreSQL with 50 parallel requests; ADR-011
- 2026-12-24 P4-01 (a621f5b): one contract test suite for all four providers; real binary against fake servers
- 2026-12-24 P4-02 (a621f5b): adapter tests; reindex with 768-dimension vectors on the real binary
- 2026-12-24 P4-03 (a621f5b): chain tests with synctest; primary answering 503 was replaced without the visitor noticing
- 2026-12-24 P4-04 (37366f1): e2e: test, save, reset; axe on /admin/ai in 4 variants; screenshots reviewed
- 2026-12-24 P4-05 (37366f1): usage tests on PostgreSQL; e2e; screenshots reviewed (found and fixed an unusable cost axis)
- 2026-12-24 P4-06 (a621f5b): budget tests down to a 4096-token window with 2000 CJK characters
- 2026-12-24 P4-07 (a621f5b): ADR-016; switching the model asks for a reindex (e2e)
- 2026-12-24 P4-08 (a621f5b): make eval 11/11 offline; negative tests catch invented prices and missing facts
- 2026-12-24 P4-09 (a621f5b): repository tests on PostgreSQL with known angles
- 2026-12-24 P5-01 (05bb6d9): message files compared by tests, no text left in components, every page opened in English by e2e
- 2026-12-24 P5-02 (05bb6d9): format tests in both languages; screenshots
- 2026-12-24 P5-03 (20a72f6): prompt, fallback and handler tests; 14 of 14 evaluation cases offline. The language check against a real model needs a key
- 2026-12-24 P5-04 (05bb6d9): e2e for the switch, hreflang, canonical, sitemap and share image; axe in English
- 2026-12-24 P6-01 (2e1be22): log handler, redaction and request-line tests; e2e follows one ID from the browser to the API
- 2026-12-24 P6-02 (8600e3f): metrics test; scraped from the real binary
- 2026-12-24 P6-03 (8600e3f): span tests; spans of a real chat request received by a local OTLP collector, without its question
- 2026-12-24 P6-04 (cd991f5): synctest for caching and recovery; S3, Supabase and four AI dialects against fake servers
- 2026-12-24 P6-05 (81df7f0): both images run read-only, without capabilities, as uid 65532, without a shell
- 2026-12-24 P6-06 (754a2d5): stack-test.sh: TLS, smoke test, sign-in, two instances, 13 of 13 requests during an update
- 2026-12-24 P6-07 (754a2d5): restore drill: 23 tables identical; it fails on purpose-made damage
- 2026-12-24 P6-08 (754a2d5): every command run against the stack; alert rules checked with promtool
- 2026-12-24 P6-09 (754a2d5): actionlint and shellcheck; ends without doing anything when secrets are missing (BLOCKERS 4)
- 2026-12-24 P6-10 (793ac1b): slow-network.spec.ts holds the scripts back; forms.test.ts rejects forms without a method
- 2026-12-25 P7-03 (2949628): test with two instances: a change is visible on both at once; DEPLOYMENT section 9
- 2026-12-25 P7-04 (2949628): header tests; ETag answers 304; CDN table in DEPLOYMENT
- 2026-12-25 P7-05 (4d0dcd8): deprecation test on /healthz; ADR-018
- 2026-12-25 P7-06 (eabbddf): static test of all SQL, repository and route isolation tests, two real sites in a browser; ADR-019
- 2026-12-25 P7-07 (125e630): second review by a separate agent; one test per fix, and the one for deleted sites was seen to fail without it
- 2026-12-25 P8-01 (bce0256): npm run lighthouse: / 98-100-100-100, admin pages 100
- 2026-12-25 P8-02 (571d0d8): axe on every route, editor and conversation; a test tabs through every page
- 2026-12-25 P8-03 (bce0256): sizes per route measured; recharts loads on demand, dnd-kit on three pages; a test limits the public page
- 2026-12-25 P8-04 (bce0256): EXPLAIN on 1.3 million rows; TestNoRouteRunsAQueryPerRow
- 2026-12-25 P8-05 (315fc89): check-coverage.py and vitest thresholds in CI
- 2026-12-25 P8-06 (bce0256): k6 up to 2,000 requests per second; docs/PERFORMANCE.md
- 2026-12-25 P8-07 (f5c8bb1): regression tests on PostgreSQL
- 2026-12-25 P9-04 (cabca28): screenshots in three variants; unit and e2e test
- 2026-12-25 P9-01 (adc7fe0): every document read against the code; link checker; CHANGELOG v2.0.0
- 2026-12-25 P9-02 (adc7fe0): bootstrap in a clean environment and browser; 51 screenshots; production stack test; gates on the final commit
- 2026-12-25 P9-03 (adc7fe0): docs/RELEASE-v2.0.0.md
- 2026-12-25 P9-05 (58c7091): restore drill with the tools of 16 and 18 and a damaged archive; CI passed all six jobs
- 2026-12-25 P9-06 (ea57db2): four runs in a row: 54 of 54 requests, the longest 1.1 s instead of 5.0 s
- 2026-12-25 P9-07 (8d256e7): six runs with 14 busy processes on 4 cores; CI passes all six jobs
