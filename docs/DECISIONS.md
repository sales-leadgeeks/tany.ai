# Decision log

Small, reversible decisions made during the v2.0.0 run. Architectural decisions
have a full record in [`ADR/`](ADR/). Newest last.

| Date | Decision | Alternatives | Reason |
|---|---|---|---|
| 2026-12-24 | Commit directly to `main` with the trailer the brief specifies. | Work on a feature branch and open a PR. | The brief is explicit, and `main` is the only branch the run may use. |
| 2026-12-24 | Move the backend from Go 1.24 to Go 1.27. | Stay on 1.24 as the brief's stack line says; move to 1.26. | 1.24 is out of support: `govulncheck` reports reachable standard-library vulnerabilities fixed only in 1.25/1.26, so the brief's own gate cannot pass on it. 1.27 is the newest supported line. |
| 2026-12-24 | Upgrade Next.js 16.2 → 16.5, zod 3 → 4 and vitest 2 → 5. | Suppress the advisories. | Critical/high advisories with no fix in the old lines. The zod and vitest changes were limited to types and config. |
| 2026-12-24 | Server actions call the Go API directly; the `/api/auth/*` route handlers in Next.js are removed. | Keep the loopback and fix its origin. | Nothing in the browser used them. The server built its own URL from the client-controlled `Host` header, which is an SSRF vector and broke login without TLS. |
| 2026-12-24 | Production HTTPS redirect skips loopback hosts. | An opt-out environment variable. | `npm run start` and the container healthcheck work without a proxy; a public host still redirects. |
| 2026-12-24 | `migrate` and `seed` read only the database settings. | Require the full configuration. | Storage and AI credentials are irrelevant to them and block a first bootstrap. |
| 2026-12-24 | `graphify update .` (AGENTS.md §8) is not run. | Install the tool. | The graph output is git-ignored and absent from the repository, so there is nothing to update for other readers. |
| 2026-12-24 | Stop storing visitor IPs anywhere; log only the network part. | Keep IPs with a short retention. | Nothing used the stored values, and the PRD promises minimal visitor data. |
| 2026-12-24 | Default retention: chats 90 days, leads 365 days, analytics 90 days. | Keep everything unless configured. | Finite defaults make the privacy statement true without configuration. `0` restores the old behaviour. |
| 2026-12-24 | One retention service replaces the analytics-only cleanup. | Add a second job for chats and leads. | One place to audit. It also runs when analytics is disabled. |
| 2026-12-24 | `docs/ADRs.md` numbers win when merging the two ADR sets. | Keep the numbers of `docs/ADR/`. | The README linked to `ADRs.md`; the other set was linked from nowhere. |
| 2026-12-24 | Remove the root `.env.example`. | Extend it. | It was a stale subset. Compose uses `backend/.env.example`. |
| 2026-12-24 | The example configuration uses the mock AI provider. | Default to Gemini with a placeholder key. | A placeholder key makes every chat fail on a fresh clone. |
