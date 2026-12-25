# tany.ai frontend

The public site and the admin panel, a Next.js App Router application. How to run it
from nothing is in the [main README](../README.md#quick-start).

## Where things are

| Path | Content |
|---|---|
| `proxy.ts` | Runs before every page: session, roles, language, security headers |
| `app/page.tsx` | The public site; `/en` is the same page in English |
| `app/admin` | One folder per page of the panel, with its Server Actions |
| `app/api` | CSV export, image upload and the health check |
| `components/chat`, `components/home` | The public site |
| `components/admin`, `components/admin/ui` | The panel, and the controls both use |
| `lib/admin-client.ts`, `lib/admin-api.ts` | Calls to the API as the signed-in admin, server only |
| `lib/i18n`, `messages` | Translations, see [ADR-017](../docs/ADR/017-internationalization.md) |
| `tests` | End-to-end tests, the mock API, Lighthouse |

UI patterns are in [DESIGN.md](../docs/DESIGN.md), and the rules for changes in
[AGENTS.md](../AGENTS.md).

## Configuration

[`.env.example`](.env.example) explains every variable. Two things to know:

- `NEXT_PUBLIC_*`, `SUPABASE_URL` and `AVATAR_ALLOWED_HOSTS` are part of the **build**.
  Changing them needs a new build.
- `JWT_SECRET` must be the one of the API. It is only used on the server.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server on <http://localhost:3000> |
| `npm run lint`, `npm run typecheck` | ESLint; route types and `tsc` |
| `npm test`, `npm run test:coverage` | Unit tests; with the coverage limit of CI |
| `npm run test:e2e` | Playwright against a production build and the mock API |
| `npm run lighthouse` | Measures the built site, see [PERFORMANCE.md](../docs/PERFORMANCE.md) |

The end-to-end tests need no backend and create their own secrets. They fail on any
error in the browser console. When a page calls a new endpoint, add it to
`tests/e2e/mock-backend.mjs`.
