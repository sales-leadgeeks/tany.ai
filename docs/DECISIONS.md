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
| 2026-12-24 | Conversations belong to a random visitor token ([ADR 013](ADR/013-visitor-owned-conversations.md)). | Signed cookies; accounts for visitors. | See the ADR. |
| 2026-12-24 | The rate limiter lets requests through when its store fails. | Refuse them. | The limits protect against abuse, not access. Refusing would turn a slow database into a full outage; sign-in has its own lock that fails closed. |
| 2026-12-24 | `CORS` answers preflight requests of unknown origins with 403. | Ignore them as before (405). | Easier to recognize in logs when `FRONTEND_ORIGIN` is wrong. |
| 2026-12-24 | A small Markdown renderer for chat answers instead of a library. | `react-markdown` with a sanitizer. | About 200 lines that only create React elements, so there is no HTML path to sanitize, and nothing extra to download on the public page. |
| 2026-12-24 | Remove framer-motion; animate with CSS. | Keep it and patch the server-rendered `opacity: 0`. | Content was invisible without JavaScript, and the library was the largest part of the public bundle for effects CSS can do. |
| 2026-12-24 | Replace the floating contact widget with a contact section, header button and footer. | Keep the widget too. | It covered content and was missing on phones, where most visitors are. |
| 2026-12-24 | The contact form posts from the browser to the API, not through a Server Action. | Server Action that forwards the client address. | The API limits per address. Behind a hosted frontend all requests would share one. |
| 2026-12-24 | Cache the knowledge base in Next.js for 60 seconds, expired at once by admin edits. | Fetch it on every page view. | Every view counted against the API's own rate limit (30 per 5 minutes per address), so a modest number of visitors broke the home page. |
| 2026-12-24 | No `loading.tsx` for `/`. | A skeleton like in the admin panel. | A streamed page needs JavaScript to replace the skeleton, and the public page must work without it. |
| 2026-12-24 | `middleware.ts` becomes `proxy.ts`. | Keep the old name. | Next.js 16 deprecates it; the behaviour is the same. |
| 2026-12-24 | The analytics page links to the Lead page instead of listing lead events. | Keep both lists. | Lead events hold no contact details, so the table was of no use. |
| 2026-12-24 | The sample profile and projects have no image URLs. | Host sample images. | The old URLs returned HTTP 400 on every fresh install. Initials are shown instead. |
| 2026-12-24 | No second factor for admins in v2.0.0. | TOTP with recovery codes. | It needs an enrolment and a recovery process that the owner has to want and run. The [security review](SECURITY-REVIEW.md) lists it as open with its mitigations. |
| 2026-12-24 | The API accepts only `application/json` bodies. | Ignore the header as before. | Other types can be sent across origins without a preflight request. |
| 2026-12-24 | Talk to the AI providers over plain HTTP. | Four official SDKs. | One request and one event format each, held to one contract test. See [ADR 015](ADR/015-ai-provider-platform.md). |
| 2026-12-24 | All other configured providers are fallbacks unless an admin deselects them. | Only the ones listed explicitly. | The brief asks for "the next configured provider". The panel and the privacy document say who can receive questions. |
| 2026-12-24 | Without a key, visitors get the knowledge-base answer instead of the mock. | Keep the silent switch to the mock. | "Mock response" on a public site looks broken and hides the missing key. |
| 2026-12-24 | The default Claude model is the current Opus, the others are small models. | A small Claude model. | It is the provider's recommended default. The model is one field in the panel, where the costs are visible as well. |
| 2026-12-24 | Reasoning effort and temperature are left to the model by default. | Low effort for speed. | Older and local models reject the parameters, and a wrong value makes every answer fail. |
| 2026-12-24 | Remove `EMBEDDING_DIM` and `PERSONALIZATION_WEIGHT`. | Keep them for compatibility. | The first allowed one value only; the second was overwritten by the value from the first migration. |
| 2026-12-24 | Existing embeddings are ignored until the next re-index. | Assume the default model computed them. | A wrong assumption gives random matches without any sign of it. |
| 2026-12-24 | Our own small message layer for Indonesian and English. | next-intl. | See [ADR 017](ADR/017-internationalization.md). |
| 2026-12-24 | No redirect to `/en` for visitors with an English browser. | Redirect on `Accept-Language`. | A shared link would open another page than the one that was shared; the switch is in the header. |
| 2026-12-24 | The share image moves to `/card/<locale>`. | `opengraph-image.tsx`. | The file convention gives one image per route, and both languages share a route. |
| 2026-12-24 | Validation messages no longer repeat the field name. | "Nama minimal 2 karakter" per field. | The message is already next to its field and is linked to it for screen readers. |
| 2026-12-24 | Mask personal data in the log handler itself, by pattern. | Trust every call site. | Messages of databases and other services can quote user input, and one forgotten call would be enough. |
| 2026-12-24 | The user agent is no longer logged for chat requests. | Keep it. | It identifies devices and served no alert; the analytics table keeps it with a retention period. |
| 2026-12-24 | Add `prometheus/client_golang` and the OpenTelemetry SDK. | Write the text format by hand; send metrics over OTLP as well. | Both are the reference implementations of formats that every monitoring system reads. Pulling metrics needs no collector on a small setup. |
| 2026-12-24 | Our own few lines of tracing for requests and queries. | `otelgin` and `otelpgx`. | They record client addresses, user agents and optionally query arguments, which this project keeps out of its telemetry. |
| 2026-12-24 | `/metrics` answers 404 until a token is set. | Open by default; a second port. | The numbers show how busy a business is and what it spends. Container platforms usually expose one port. |
| 2026-12-24 | Storage and AI problems make `/readyz` say `degraded`, not `503`. | Fail readiness when any dependency fails. | All instances share these services. Failing would take the whole API out of rotation, although it still answers from the knowledge base. |
| 2026-12-24 | Distroless images; the API checks its own health. | Alpine with `wget`. | Nothing in the image that an attacker could use, and no packages to patch. |
| 2026-12-24 | Production runs on Docker Compose with Caddy. | Kubernetes manifests; nginx with certbot. | One owner and one small server. Caddy renews certificates by itself and finds new API instances through DNS. The images run anywhere else too. |
| 2026-12-24 | The Deploy workflow builds images with plain `docker` commands. | Third-party actions. | Fewer parties that can touch the deployment secrets. |
| 2026-12-24 | Remove the hard-coded Supabase host from `next.config.ts`. | Keep it as a default. | Every installation would fetch images from a project its owner does not control. The variables for it already exist. |
| 2026-12-24 | `test-login.sh` becomes `scripts/smoke-test.sh`. | Fix it. | It had a live address as its default and printed session tokens. |
| 2026-12-24 | One database with a `tenant_id` in every query, checked by three tests. | Row-level security; a schema per tenant. | See [ADR 019](ADR/019-multi-tenancy.md). |
| 2026-12-24 | AI models and retention periods stay settings of the installation. | Per tenant. | Its operator holds the API keys, pays the bills and answers for the data. |
| 2026-12-24 | Stop writing `analytics_summary`. | Add the tenant to it. | It was written after every chat with a query over the whole day and never read. |
| 2026-12-24 | One generic table type for services, projects and skills. | Add the condition to three copies of the same code. | One place to get it right. |
| 2026-12-25 | Coverage has a limit per Go package, not one for all. | A total. | A total hides a new package without tests. |
| 2026-12-25 | Lighthouse runs from a small script against the mock API. | Lighthouse CI. | It needs a session for the admin pages, and a server for reports would be one more thing to run. |
| 2026-12-25 | Search in conversations reads the table. | A trigram index. | 0.4 s with 425,000 messages; the index would slow down every answer. |
| 2026-12-25 | Drop three indexes on `analytics_events`. | Keep them. | No query used them with 350,000 rows. |
| 2026-12-25 | With several sites, the web server's copy of a site lives for an hour at most. | Never reuse copies; tell every web server about a deletion. | It bounds how long a deleted site can stay visible, and an outage of the API of less than that still goes unnoticed most of the time. |
| 2026-12-25 | At most three background jobs per API instance. | A larger connection pool. | Every job holds a connection. The owner can try again; visitors cannot. |
| 2026-12-25 | The owner decided: keep the data of visitors by default. Replaces the periods of 90 and 365 days from 2026-12-24. | Finite defaults. | Deleting starts with the API and cannot be undone, so it has to be asked for. Choosing periods is now up to the operator; the privacy page says why to do it. |
| 2026-12-25 | Play two small pictures with `lottie-web` (light build), loaded when one is shown. Their files are written by a script in the repository. | Animated SVG by hand; `@lottiefiles/dotlottie-web`, which needs WebAssembly and so a weaker Content Security Policy. | Six parts that move one after the other are easier to change in a script than in keyframes, and the 47 kB never load with a page. |
| 2026-12-25 | Change several rows with one request per row, one after the other. | A bulk endpoint. | It needs no change of the API, and one failure leaves the others alone. Lists of visitors show 20 rows at a time, so the wait is short. |
| 2026-12-25 | The public page gets glossy materials, the admin panel stays flat. | One look for both. | The page has seconds to win somebody over; the panel is used every day, and there gloss is noise. |
| 2026-12-25 | The ground of the public page is a fixed layer as large as the window. | A background on the wrapper of the page. | On a page of several windows the lights in the corners would hardly ever be seen, and a background that is attached to the window is painted again with every scroll. |
| 2026-12-25 | Drop the desk that gathers while the page scrolls. | Draw its six things again with light and shadow. | One object that takes part in the answer says more than six beside it. The desk stays at the login and on error pages. |
| 2026-12-26 | The video and the screenshots of the README are files in `docs/media/`, 8 MB in all. | Upload them to GitHub outside of the repository; Git LFS. | They belong to a commit and also show in a clone. Every new version stays in the history, so replace them only when the look changes. |
| 2026-12-26 | PostgreSQL 18. | 19, released on 2026-11-19. | It holds the data of the owners, and 19 has no maintenance release yet. |
| 2026-12-26 | TypeScript 6.0. | 7.1, the version written in Go. It builds the app. | `typescript-eslint` refuses to run with it. Move when it is supported. |
| 2026-12-26 | ESLint 10, although three plugins of `eslint-config-next` still name 9 as their newest. | Stay on 9. | 9 is no longer supported. With a file full of mistakes both find the same 19 problems with the same 86 rules. |
| 2026-12-26 | The types of Node.js stay at 22, while the containers run 26. | The types of 26. | The app promises to run on 22 or newer, so nothing newer may be used by accident. |
