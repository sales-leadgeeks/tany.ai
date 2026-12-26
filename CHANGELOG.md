# Changelog

Dates are the commit dates in this repository. Versions up to 1.4 were not
tagged.

## Unreleased

### Changed
- **Needs action:** the containers use PostgreSQL 18 instead of 16. A database with data has to
  be moved first, see `docs/RUNBOOKS.md`; until then the container refuses to start and
  leaves the data alone. `pg_dump` for backups has to be version 18 or newer.
  A hosted database can stay on 16 or 17.
- Node.js 26 replaces 24 in the web image and in CI. TypeScript 6, ESLint 10 and the newest
  stable versions of all packages, among them gin, pgx, `lib/pq`, `pgvector-go`, Tailwind CSS,
  Recharts, `lucide-react` 1 and `@dnd-kit/sortable` 10.
- New design for the public site, the chat, sign-in and the admin panel. The chat stands
  beside the price list, and an answer marks the lines of the page that it names. See
  `docs/DESIGN.md`; what it replaces is in `docs/UI_AUDIT.md`.
- Services are compared on one price scale. Skills are shown on the public site.
- Each service has a link that asks the assistant about it.
- The dashboard starts with what visitors asked and wrote.
- Questions before deleting are part of the page and name what goes; results of lists are
  messages in a corner that wait while they are read.
- Forms in the admin panel show which parts are filled in.
- The public page has a look of its own, with colour, gloss and depth: one large card for the
  chat, raised cards for prices, projects and contact, and a floating menu that shows the
  section that is read. The admin panel stays flat.
- The first service and the first project of the owner are shown large.

### Added
- A short video of the app and screenshots in the README (`docs/media/`).
- Several leads, conversations, services, projects or skills can be selected and deleted,
  shown, hidden or featured together.
- The public page opens with a short example of what the chat does. It plays once per session,
  ends with the first key, click or scroll, and is left out with reduced motion.
- The price of a service lights up when an answer names it.
- Small animated pictures for a sent message and an empty lead list (`lottie-web`, loaded only
  when one is shown).

## v2.0.0 - 2026-12-25

How to update, and what to check, is in
[`docs/RELEASE-v2.0.0.md`](docs/RELEASE-v2.0.0.md).

### Added
- `docs/DATA-MODEL.md`, `docs/DATA-PRIVACY.md` and `SECURITY.md`.
- Optional retention periods for chats (`CHAT_RETENTION_DAYS`) and leads
  (`LEAD_RETENTION_DAYS`) besides the one for analytics. Nothing of visitors is deleted
  unless a period is set; expired refresh tokens always are.
- `migrate down`, `migrate version` and `migrate force`.
- `make verify` runs every CI gate locally.
- A test that fails when `docs/openapi.yaml` and the registered routes differ.
- Contact requests: `POST /api/v1/leads`, and admin endpoints to list, search,
  export and delete leads and visitor conversations.
- Visitors see the list of their own conversations. Each belongs to a random
  token kept in the browser.
- Public site: header, contact form, footer, page metadata, share image, sitemap,
  robots file and structured data.
- Chat: formatted answers, a typing indicator, a copy button, and a retry that does
  not repeat the question.
- Admin: Lead and Percakapan pages with search and CSV export; search and filters on
  every list; a guard and a sticky bar for unsaved changes; loading and error
  states per page; a notice when analytics is off.
- Signing in returns to the page that was asked for, and the password can be shown.
- Settings: change the password, and log out on every device.
- axe accessibility checks on every route, on desktop and phone, light and dark, and a
  test that walks through every page with the Tab key.
- Lighthouse limits, a load test and test coverage limits. See `docs/PERFORMANCE.md`.
- Chat with OpenAI, Anthropic and Ollama besides Gemini, and embeddings with Gemini
  and Ollama besides OpenAI. When a provider fails, the next configured one answers.
- Admin page for the AI settings: provider, model, limits, fallbacks and a test
  prompt. API keys stay in the environment.
- Tokens and estimated costs of every AI call, per model and per day.
- English besides Indonesian: the public site at `/en`, and the login page and admin
  panel with a switch. Dates, numbers and prices follow the language.
- The assistant answers in the language of the question. Answers without an AI
  provider follow the page (`locale` in the chat request).
- Prometheus metrics at `/metrics` when `METRICS_TOKEN` is set, and OpenTelemetry
  traces when an OTLP endpoint is configured.
- `/readyz` also reports storage and the selected AI provider, checked in the
  background without cost.
- Several owners in one installation with `MULTI_TENANT=true`: each has a domain,
  content, visitors and admins of their own. A new page **Situs** and the role
  `tenant_admin` manage them. An installation with one owner does not change.
- `deploy/compose.yml`: production on one server with TLS, several API instances and
  updates without a failed request. A `Deploy` workflow uses it once its secrets exist.
- `scripts/restore-db.sh`, `scripts/restore-drill.sh`, `scripts/smoke-test.sh` and
  `scripts/stack-test.sh`; `docs/RUNBOOKS.md` and alert rules for Prometheus.
- `api reset-password` for an admin who lost the password.
- CDNs can serve the public knowledge base during an outage, and uploaded images
  forever.
- One request ID connects the log lines of the web server, the API and its jobs.

### Changed
- Statistics are kept forever unless `ANALYTICS_RETENTION_DAYS` is set. It was 90 days.
- Container images have no shell, run as a non-root user and work with a read-only
  file system. Node.js 24 replaces 22 there and in CI.
- The daily summary table of analytics is no longer written. Nothing read it, and it cost a
  heavy query per chat.
- The frontend no longer accepts images from a hard-coded Supabase project. Set
  `SUPABASE_URL` or `AVATAR_ALLOWED_HOSTS` when it is built.
- One log line per API request instead of two. It names the route instead of the
  address, and personal data in error messages is masked. `LOG_LEVEL` is new.
- `AI_PROVIDER` must name a known provider. A provider without its key no longer
  falls back to the mock: visitors get an answer from the knowledge base.
- The default models are current ones; `gemini-1.5-pro` no longer exists.
- After this update, run **Personalisasi → Perbarui data** once. Existing vectors do
  not say which model computed them and are ignored until then.
- The knowledge base allows 300 requests in 5 minutes per address instead of 30. Change
  `KB_RATE_LIMIT_PER_5MIN` if you copied the old value.
- One admin header, one set of controls and consistent Indonesian copy.
- Animations are plain CSS. `framer-motion` is gone, and the page is complete
  without JavaScript or with reduced motion.
- The web server caches the knowledge base for a minute
  (`KNOWLEDGE_CACHE_SECONDS`); admin edits still show at once.
- When the AI provider fails, the chat answers from the knowledge base instead of
  only apologizing, and marks the response with `fallback`.
- The backend needs Go 1.27; the frontend uses Next.js 16.5 and zod 4.
- CI runs PostgreSQL with pgvector, applies the migrations, and adds type checking,
  the race detector, govulncheck and npm audit.
- The Playwright suite signs in through the login form and no longer skips the
  admin flows.
- One PRD, one set of decision records and one deployment guide.

### Removed
- `EMBEDDING_DIM`, which accepted a single value, and `PERSONALIZATION_WEIGHT`, which
  had no effect. The weight is set in the panel.

### Deprecated
- `GET /healthz`: use `/livez` or `/readyz`. It goes away on 2027-07-01 at the
  earliest. The rules are in `docs/ADR/018-api-versioning.md`.

### Fixed
- The public page no longer breaks when a synchronized project is visible, and a new
  site no longer claims that its profile was updated in the year 1.
- The main buttons of the public page show the keyboard focus.
- `scripts/restore-db.sh` works with the tools of PostgreSQL 17 and later, too.
- The four buttons of a table row in the admin panel stay on one line.
- The event list of analytics works with events that have no user agent, and a period
  that ends the day before it begins is refused instead of empty.
- An edit made through one API instance is visible on all others at once. It used to
  take up to a minute.
- A form submitted before its scripts had loaded sent its values as part of the
  address, including the password on the login page. Signing in now works without
  scripts, and other forms wait for them. Input typed early is no longer lost.
- Personalization picks only text that is related to the question. The similarity
  was computed with the wrong sign, so everything passed the filter.
- Jobs survive restarts: their outcome is stored, a crashed one is reported as
  interrupted, and no job runs twice when there are several API instances.
- Stopping the API lets chat answers and jobs in progress finish
  (`SHUTDOWN_TIMEOUT`). Every request now has a time limit, and a provider that
  does not answer within 90 seconds is replaced by the knowledge-base answer.
- A content sync that is interrupted, or cannot read some pages, no longer counts
  as complete, so the missing pages are read next time.
- `external-sync` needs only the database settings. The scheduled workflow failed
  without storage credentials.
- A service price and a project's list of technologies can be removed again.
- Lists with equal sort positions no longer repeat or skip records between pages.
- Base styles no longer override utility classes, which gave link buttons dark text
  on purple and hid the red outline of invalid fields.
- A strict Content Security Policy now covers every page, including the login page.
- Dates no longer differ between the server and the browser.
- The assistant knows the whole knowledge base. The prompt used to carry one
  service and one project for most questions.
- Restoring a conversation shows it again: `GET /api/v1/chats/{id}/messages`
  returned field names the browser could not read.
- Chatting with an expired conversation ID starts a new conversation instead of
  failing, and long questions with multi-byte characters no longer crash.
- Signing in works without TLS in front of the app, and logging out no longer
  logs a server error.
- `LEAPCELL_API_KEY`, `LEAPCELL_PROJECT_ID` and `LEAPCELL_TABLE_ID` were
  documented but never read.
- `npm ci` failed because the lockfile was out of sync.

### Security
- The content sync refuses more reserved address ranges and non-standard ports, and
  limits redirects and nested sitemaps.
- The API works out client addresses behind a proxy (`TRUSTED_PROXIES`), limits
  chat per visitor as well as per address, and caps the answers generated at one
  time. The counters can be shared between instances (`RATE_LIMIT_STORE`).
- CORS no longer allows credentials, the `Authorization` header, or localhost in
  production. An invalid `FRONTEND_ORIGIN` stops the API from starting.
- Uploaded files must decode as an image and stay below 24 megapixels. A file
  with unknown content used to be accepted under the type the client claimed.
  When SVG is enabled, it is rebuilt from an allowlist of elements.
- The API validates every request body itself and names the fields that are
  wrong. Links must be `http` or `https`, bodies are limited to 256 KiB, and a
  client can no longer create a second profile by sending an ID.
- Helpers that return the admin access token could be called from the browser as
  Server Actions, which defeated the HttpOnly cookie. They are server-only now.
- Reusing an old refresh token ends the session, and a session lasts 30 days at
  most. Admins have to sign in once after the upgrade, because the refresh cookie
  is now named `__Host-refresh`.
- Five wrong passwords in a row lock an account for a short, growing time.
- Ended sessions are refused at once instead of when the access token expires.
- Conversations can no longer be read, renamed or deleted by anyone who knows
  their ID.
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
