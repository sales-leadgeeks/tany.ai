# Release notes: v2.0.0

From the working prototype of v1.5 to something that can be left running: every
milestone of the [roadmap](../ROADMAP.md) up to v2.0.0 is done. The full list of
changes is in the [changelog](../CHANGELOG.md).

## Know this before you update

1. **Nothing of your visitors is deleted unless you ask for it.** Conversations, leads and
   statistics are kept forever by default. If your environment already contains
   `ANALYTICS_RETENTION_DAYS=90` from the old example file, statistics older than that
   are still deleted; set it to `0` to keep them. To let data expire, see
   [data privacy](DATA-PRIVACY.md).
2. **A push to `main` may deploy by itself.** If Vercel or another host watches this
   repository, it has already built these commits. Check there first, and follow the
   order below: database, API, frontend.

## What changed

- **Visitors** get a finished site with a contact form, in Indonesian and English. The
  chat knows the whole knowledge base, remembers the conversation, keeps a history
  only its visitor can see, and still answers when no AI provider does.
- **The owner** can read, search, export and delete leads and conversations, choose and
  test AI models with backups, see what they cost, and change the password.
- **Security** was reviewed against OWASP ASVS level 2. 23 findings were fixed, among
  them conversations that anyone with the ID could read, access tokens that browser
  code could get, and a password that could end up in the address of the login page.
  See the [review](SECURITY-REVIEW.md).
- **Privacy**: no IP addresses, no text of visitors in logs, and periods after which data
  is deleted, if you set them.
- **Operation**: small images without a shell, a production stack with TLS and updates
  without a failed request, metrics, traces, alert rules, a restore drill and
  [runbooks](RUNBOOKS.md).
- **Scale**: several API instances share jobs, rate limits and changes. One
  installation can serve several owners (`MULTI_TENANT`, off by default).

## Updating from v1.x

Times are for a small database. Details are in the [deployment guide](DEPLOYMENT.md).

1. **Back up the database** and check that the file can be read:

   ```bash
   scripts/backup-db.sh
   ```

2. **Update the environment of the API.** The examples explain each variable:
   [`backend/.env.example`](../backend/.env.example).

   | Variable | What to do |
   |---|---|
   | `ANALYTICS_RETENTION_DAYS` | Set it to `0` to keep all statistics |
   | `CHAT_RETENTION_DAYS`, `LEAD_RETENTION_DAYS` | Optional: days after which conversations and leads are deleted |
   | `FRONTEND_ORIGIN` | Has to be an exact origin such as `https://example.com`. A path or a wildcard now stops the API |
   | `TRUSTED_PROXIES` | Set it to `private` behind a load balancer. Otherwise all visitors share one rate limit |
   | `REFRESH_COOKIE_NAME` | Remove it, or change `__Host_refresh` to `__Host-refresh` |
   | `KB_RATE_LIMIT_PER_5MIN`, `KB_RATE_LIMIT_BURST` | Remove them, or change 30 to 300. The old value can make your own site fail while you edit |
   | `AI_PROVIDER` | Has to name a known provider: `gemini`, `openai`, `anthropic`, `ollama`, `leapcell` or `mock`. Without its key the chat answers from the knowledge base, no longer with a mock |
   | `EMBEDDING_DIM`, `PERSONALIZATION_WEIGHT` | Remove them, they have no effect |
   | `METRICS_TOKEN`, `RATE_LIMIT_STORE`, `OTEL_EXPORTER_OTLP_ENDPOINT` | Optional |

3. **Update the environment of the frontend and build it again.**

   | Variable | What to do |
   |---|---|
   | `SUPABASE_URL` or `AVATAR_ALLOWED_HOSTS` | New: name the host of your images at build time. It used to be fixed in the code |
   | `NEXT_PUBLIC_SITE_URL` | New: the public address, for search engines and link previews |
   | `NEXT_PUBLIC_APP_URL` | Remove it |

4. **Run the migrations.** They only add things, so the old API keeps working:

   ```bash
   make migrate
   ```

   Leave the admin panel alone until step 6 is done. While both versions run, a changed
   price can take a minute to show, and a new personalization weight is lost.

5. **Deploy the API** and wait until `/readyz` answers `200`. On one server:

   ```bash
   docker compose -f deploy/compose.yml up -d --wait
   ```

6. **Deploy the frontend.**

7. **Check the result:**

   ```bash
   scripts/smoke-test.sh https://example.com https://api.example.com
   ```

8. **Sign in again.** Every session ended, because the cookie has a new name. If you use
   personalization, click **Personalisasi → Perbarui data** once.

To go back, deploy the previous API and frontend. The new schema works with them **as
long as you have not added a second site**, see [Rollback](DEPLOYMENT.md#6-rollback). A first installation is described in
[section 5](DEPLOYMENT.md#5-production-di-satu-server) of the guide.

## How it was verified

The last commit of every push had to pass all quality gates first. `make verify` runs the
same ones.

| Check | Result |
|---|---|
| Go: format, vet, tests with the race detector on PostgreSQL, `govulncheck` | 345 tests pass, 90 % of the statements covered, at least 80 % in every package |
| Frontend: ESLint, `tsc`, unit tests, build, `npm audit` | 397 tests pass, 81 % of the lines covered, no known vulnerability |
| End-to-end tests in a browser | 81 tests pass. axe finds no serious or critical problem on any route; everything can be reached with the keyboard |
| Lighthouse on a simulated phone | `/`: performance 98, accessibility 100, best practices 100, SEO 100. Admin pages: accessibility 100 |
| Migrations | Up, down and up again; an installation with data upgraded and rolled back |
| Load | 1,449 requests per second without a failure on 4 cores, see [PERFORMANCE.md](PERFORMANCE.md) |
| Production stack in containers with TLS | Smoke test passes. During an update no request fails and the longest waits 1.1 seconds. A restored backup is identical |
| README on a fresh clone | Site, chat, sign-in and an edit work after following it word for word |
| Every page by eye | Desktop light, desktop dark and phone dark |
| CI on GitHub | All six jobs pass on `8d256e7`: documentation, backend, frontend, end-to-end, Lighthouse, production stack |

The last looks still found things: a synchronized project that took the public page
down, buttons without a visible focus, a deleted site that stayed online, and forms
that had lost their spacing. CI showed that a backup could not be restored with tools of
PostgreSQL 17 or later, and that requests could wait 5 seconds during an update. All are fixed, with tests.

## What still needs a person

The [blockers list](BLOCKERS.md) says for each where it plugs in and how to check it.

1. **A license.** None was ever committed.
2. **`EXTERNAL_SYNC_POSTGRES_URL`** for the scheduled content sync.
3. **A server, a domain and the secrets** for the deploy workflow.

Nothing was tried against a real AI provider, a real storage service or a production
database. After the first deployment, open **Pengaturan AI** and send a test prompt with
each provider you use, and upload an image.

No release tag was created. When you are satisfied with the deployment:

```bash
git tag -a v2.0.0 -m "v2.0.0" && git push origin v2.0.0
```
