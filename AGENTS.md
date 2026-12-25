# tany.ai AI Coding Assistant Configuration (AGENTS.md)

Welcome, AI Coding Assistant! This document provides crucial context and guidelines for working on the tany.ai project. Please read this carefully before making modifications.

## 1. Project Overview

**tany.ai** is a monorepo containing a Go backend and a Next.js frontend.

**Repository Structure:**
- `backend/` — Go 1.27 API server and background workers
- `frontend/` — Next.js 16 frontend application
- `docs/` — Architecture, guides, and ADRs (Architecture Decision Records)
- `graphify-out/` — Knowledge graph data (local only, git-ignored)

## 2. Tech Stack

- **Backend:** Go 1.27, Gin framework, sqlx
- **Database:** PostgreSQL with `pgvector`
- **Frontend:** Next.js 16, React 19, Tailwind CSS v4 (motion: CSS, View Transitions and `lib/motion.ts`; `lottie-web` only for the two files that `npm run lottie` writes)
- **Language:** TypeScript (for frontend)

## 3. Development Commands

Use the following `make` targets to run the project locally:

- `make dev` — start both backend and frontend
- `make api` — start backend only
- `make web` — start frontend only
- `make migrate` — database setup (migrations)
- `make seed` — database setup (seed data)
- `make backend-test` — run backend tests
- `make frontend-test` — run frontend tests
- `make backend-build` — build the backend
- `make frontend-build` — build the frontend
- `make frontend-lint` — lint frontend
- `make external-sync` — sync external content
- `make eval` — check the assistant's answers about the sample data (offline; see `docs/AI_PROVIDERS.md`)
- `make verify` — run every CI gate (`scripts/verify.sh backend|frontend|e2e|lighthouse` for one part)
- `make migrate-down` — roll back the last migration

Before claiming a change is done, run `make verify` with `POSTGRES_URL` set. Without it the database tests are skipped.

## 4. Backend Patterns

- **Architecture:** Handler → Repository pattern with dependency injection.
- **Dependency Injection:** All handlers receive dependencies via their constructor (e.g., `NewXxxHandler`).
- **Cache Invalidation:** Knowledge base cache invalidation is handled via the `invalidateKnowledge` callback.
- **Background Jobs:** Handled via `jobs.Manager` with mutual exclusion guarantees.
- **Configuration:** Loaded exclusively from environment variables (`internal/config/env.go`).
- **AI:** `internal/ai` talks to the providers, `internal/assistant` decides which one is used. A new provider has to pass the contract in `internal/ai/stream_test.go`.
- **Responses:** Standardized error and data responses via `httpapi.RespondError()` and `httpapi.RespondData()`.
- **Logging:** `slog.InfoContext(ctx, "snake_case_event", ...)`. The context adds the request ID; a test rejects calls without one. Never log what a visitor typed.
- **API changes:** `/api/v1` keeps its promises, see [ADR-018](docs/ADR/018-api-versioning.md). A route that goes away gets `middleware.Deprecated`.
- **Tenants:** An owner's data has a `tenant_id`, and every query on it uses `tenant.ID(ctx)`. Keep the context: background work needs `tenant.With`. Tests check every SQL statement and every admin route. See [ADR-019](docs/ADR/019-multi-tenancy.md).
- **Middleware Stack:** RequestID → Observe → RecoverWithLog → SecurityHeaders → CORS.
- **Security:** Admin routes are guarded by `Authn` + `AuthzAdmin`; what concerns the whole installation also by `AuthzInstallation`.

## 5. Frontend Patterns

- **App Router:** Utilizes Server Components (for data fetching) and Server Actions (for mutations).
- **Authentication:** BFF auth pattern — tokens are stored in HttpOnly cookies and never exposed to JS.
- **API Clients:**
  - Standard client in `lib/api-client.ts` with automatic token refresh.
  - Server-side API client in `lib/api-client-server.ts`.
  - Admin API functions in `lib/admin-api.ts`.
- **Mutations:** Server Actions go through `runAction` / `runValidatedAction` in `lib/server-action.ts`. Set `changesKnowledge` when the change is visible to the public.
- **Forms:** Use `components/ui/Form.tsx` for forms with a submit handler; a plain `<form>` needs `method="post"` or a Server Action, or the values can end up in the address.
- **Texts:** No text in components. Add it to `messages/id/*.json` and `messages/en/*.json`; use `getI18n()` on the server and `useI18n()` in client components. Client components only get the groups their layout or page passes to `I18nProvider`.
- **Validation:** Forms and payloads are validated using Zod schemas in `lib/validators.ts`. Each is a function of the translator: `skillSchema(t)`.
- **Design:** [DESIGN.md](docs/DESIGN.md) says why things look and move as they do. Tailwind's own colours, sizes, radii and shadows are removed, so a class such as `text-sm` or `bg-white` does nothing: use the tokens in `globals.css`. An animation needs one of the five jobs listed there.
- **Public page:** It is made of the `.ls-*` materials in `app/living-surface.css`. Change only the variables at the top of that file. Do not add flat utilities (`bg-*`, `border`, `shadow-*`, `rounded-*`) to an element with a material: they win over it. Use the button variants `gloss` and `pill`, and `well` for fields.
- **Opening scene:** `components/home/ask-scene.ts` with the kit in `src/motion/`. Together with the landing it must stay under five seconds, end at the first touch and leave nothing behind; `tests/e2e/opening.spec.ts` checks it.
- **CSS:** Element defaults go in `@layer base` in `globals.css`; an unlayered rule overrides every Tailwind utility.
- **Notifications:** Results of a form appear in a `StatusMessage` next to it; results of a list or of several rows in a toast (`useToast`). Ask before anything that cannot be undone with `useConfirm`, never with `window.confirm` or a toast.
- **Interactivity:** Drag-and-drop functionality implemented with `@dnd-kit`.

## 6. Testing

- **Backend:** `go test ./...`. Integration tests use `internal/testdb`, which creates a throwaway migrated database on the server in `POSTGRES_URL`.
- **API contract:** `go test ./internal/server` fails when `docs/openapi.yaml` and the registered routes differ.
- **Frontend:** `npm test` (vitest for unit tests; render with `tests/helpers/render.tsx`), `npm run test:e2e` (Playwright for E2E tests).
- **Pages on the server:** `renderPage` in `tests/helpers/page.tsx` renders async pages in a unit test.
- **Limits:** CI wants 80% coverage in every Go package, 70% of the frontend lines, and the Lighthouse scores in [PERFORMANCE.md](docs/PERFORMANCE.md).
- **Mock Backend:** A mock backend for testing is available at `frontend/tests/e2e/mock-backend.mjs`.

## 7. Key Files

- `backend/internal/server/server.go` — all route registration and DI
- `backend/internal/config/env.go` — all configuration
- `backend/internal/retention/retention.go` — what is deleted and when
- `frontend/proxy.ts` — auth enforcement, session refresh and Content Security Policy
- `frontend/app/globals.css` — every colour, size, duration and curve
- `frontend/app/page.tsx` — public landing page
- `frontend/app/admin/layout.tsx` — admin shell

## 8. graphify Integration

- The project maintains a knowledge graph at `graphify-out/`.
- `graphify` is optional tooling: skip this section when it is not installed.
- For questions regarding the codebase, utilize the commands: `graphify query`, `graphify path`, `graphify explain`.
- **Crucial:** After modifying code, run `graphify update .` to keep the graph in sync.
- If `graphify-out/wiki/index.md` exists, use it for navigating the codebase structure.

## 9. Documentation

- One source of truth per topic; link to it instead of repeating it.
- Record architectural decisions in `docs/ADR/` and small ones in `docs/DECISIONS.md`.
- Update `docs/DATA-MODEL.md` and `docs/DATA-PRIVACY.md` with any schema change that touches personal data.
