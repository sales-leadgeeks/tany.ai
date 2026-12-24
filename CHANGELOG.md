# Changelog

Dates are the commit dates in this repository. Versions up to 1.4 were not
tagged.

## [Unreleased] - v2.0.0

### Added
- `docs/DATA-MODEL.md`, `docs/DATA-PRIVACY.md` and `SECURITY.md`.
- Retention for chats (`CHAT_RETENTION_DAYS`), leads (`LEAD_RETENTION_DAYS`) and
  analytics, plus deletion of expired refresh tokens. It runs even when
  analytics is disabled.
- `migrate down`, `migrate version` and `migrate force`.
- `make verify` runs every CI gate locally.
- A test that fails when `docs/openapi.yaml` and the registered routes differ.

### Changed
- The backend needs Go 1.27; the frontend uses Next.js 16.5 and zod 4.
- CI runs on Node 22 and PostgreSQL with pgvector, applies migrations, and adds
  type checking, the race detector, govulncheck and npm audit.
- The Playwright suite signs in through the login form and no longer skips the
  admin flows.
- One PRD, one set of decision records and one deployment guide.

### Fixed
- Signing in works without TLS in front of the app, and logging out no longer
  logs a server error.
- `LEAPCELL_API_KEY`, `LEAPCELL_PROJECT_ID` and `LEAPCELL_TABLE_ID` were
  documented but never read.
- `npm ci` failed because the lockfile was out of sync.

### Security
- Raw client IP addresses are no longer stored in analytics or written to logs;
  a migration removes the stored ones.
- Server actions no longer derive their request target from the `Host` header.
- Dependencies with known vulnerabilities are upgraded.

## 2026-12-25

### Added
- Progress polling, an empty state and Indonesian results for external sync.
- Mobile navigation drawer and card layouts in the admin panel.

### Fixed
- Gemini streams are read to the end instead of stopping at the first chunk.
- Enter sends a chat message.
- Light and dark mode on every page, with a nonce for the theme script.
- Analytics shows errors and empty states.
- Prices use one format; a broken avatar falls back to initials.

### Removed
- The placeholder statistics page and API-key form.

## 2026-11-17

### Security
- Chat sessions no longer store values derived from an IP address, and listing
  sessions by IP is disabled.

## v1.5.0 - 2026-08-14

### Added
- Streaming chat answers over Server-Sent Events.
- Conversation memory across turns.
- Chat sessions with a history sidebar.

## v1.4.0 - 2026-08-12

### Added
- Dockerfiles and a Compose stack.
- OpenAPI specification.
- Database backup script with systemd and cron examples.
- Separate liveness and readiness probes, request IDs and consistent errors.
- Background jobs for re-indexing and external sync.
- Pre-commit hooks.

## v1.3.0 - 2025-10-29

### Added
- Personalization with OpenAI embeddings in `pgvector`, and an admin page for it.

## v1.2.0 - 2025-10-29

### Added
- Analytics events, daily summaries and an admin dashboard.

## v1.1.0 - 2025-10-29

### Added
- Content sync from noahis.me: command, admin page and scheduled workflow.
- Project duration, price and budget labels.

## v1.0.0 - 2025-10-24

### Added
- Admin management of the profile, skills, services and projects; grounded AI
  chat; JWT authentication; CI.
