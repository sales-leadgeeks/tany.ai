# tany.ai

[![CI](https://github.com/sales-leadgeeks/tany.ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sales-leadgeeks/tany.ai/actions/workflows/ci.yml)

An AI representative for a freelancer or consultant. Visitors chat with an
assistant that answers from the owner's own data: profile, skills, services,
projects and synchronized articles. The owner manages that data in an admin
panel.

<a href="docs/media/tour.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/tour-still.webp">
    <img src="docs/media/tour.webp" width="880" alt="A visitor asks what a website costs. The answer appears word by word, and a highlighter marks the services on the page that it names.">
  </picture>
</a>

**[Watch the whole tour](docs/media/tour.mp4)** (34 seconds, no sound): the opening, a question
and its answer, dark mode, a message from a visitor, the phone and the admin panel. Why things
move the way they do is in [Design](docs/DESIGN.md).

## Features

- **Public site and chat** in Indonesian and English. Answers stream in, remember the
  conversation, and come from the owner's data even when no AI provider is available.
- **Admin panel** for the profile, skills, services and projects; leads and
  conversations with search and CSV export; images; analytics.
- **AI models of your choice**: Gemini, OpenAI, Anthropic or Ollama, with backups when
  one fails, a test page and the cost of every call.
- **External content** synchronized from sites you allow, on a schedule or on demand.
- **Personalization** with `pgvector`: the assistant picks up how the owner writes.
- **Several owners in one installation**, each with their own domain, if you want that.
- **Privacy**: no stored IP addresses, no text in logs, and optional expiry of old data.
- **Made to be operated**: container images, probes, metrics, traces, alerts, backups
  with a restore drill, and runbooks.

## Screenshots

An answer marks the lines of the page that it is about.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/page-dark.webp">
  <img src="docs/media/page-light.webp" width="880" alt="The public page: the chat with an answer on the left, and on the right the price list, where the two services from the answer are marked in yellow.">
</picture>

On a phone the chat comes first, and a bar for questions stays at the bottom.

<img src="docs/media/phone.webp" width="880" alt="Three phone screens: the chat with ready-made questions, the price list, and an answer about projects in dark mode.">

In the admin panel the owner looks after everything that the answers use.

| Dashboard | Analytics |
|---|---|
| <img src="docs/media/admin-dashboard.webp" width="430" alt="Dashboard with the latest conversations and leads, and a list of what the answers use."> | <img src="docs/media/admin-analytics.webp" width="430" alt="Analytics with the number of chats and leads, the response time and three charts by day."> |
| **Services** | **AI settings** |
| <img src="docs/media/admin-services.webp" width="430" alt="List of services with duration, price, a switch for each, and handles to change the order."> | <img src="docs/media/admin-ai.webp" width="430" alt="AI settings with the provider, the model, its limits and a test question."> |

The pictures and the video show the real app with made-up data in English. A script stands in
for the AI model, so the answers are examples.

## Stack

| Part | Technology |
|---|---|
| Backend | Go 1.27, Gin, sqlx, PostgreSQL 16 with `pgvector` |
| Frontend | Next.js 16, React 19, Tailwind CSS v4 |
| AI | Gemini, OpenAI, Anthropic or Ollama, with automatic fallback |
| Storage | Supabase Storage or any S3-compatible service |

## Quick start

You need [Go](https://go.dev/) 1.27, [Node.js](https://nodejs.org/) 22 or newer, `make`,
and Docker (only for the database).

1. **Clone and install**

   ```bash
   git clone https://github.com/sales-leadgeeks/tany.ai.git
   cd tany.ai
   npm ci --prefix frontend
   ```

2. **Start PostgreSQL with pgvector**

   ```bash
   docker run -d --name tanyai-db -p 5432:5432 \
     -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=tanyai_dev \
     pgvector/pgvector:pg16
   ```

3. **Create the environment files**

   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```

   The defaults match the database above, and the two `JWT_SECRET` values already
   match each other. Replace them before any deployment. Without an AI key the
   chat uses a mock provider.

4. **Create the schema and the first admin account**

   ```bash
   make migrate
   ADMIN_BOOTSTRAP_PASSWORD='choose-a-password' make seed
   ```

5. **Run both apps**

   ```bash
   make dev
   ```

   The site is on <http://localhost:3000> and the API on <http://localhost:8080>.
   Sign in at <http://localhost:3000/login> as `admin@example.com` with the
   password from step 4. Uploading images needs an object storage; until one is set in
   `backend/.env`, `/readyz` reports `degraded` and everything else works.

To run everything in containers instead, see
[Docker Compose in the deployment guide](docs/DEPLOYMENT.md#5-production-di-satu-server).

## Commands

| Command | Purpose |
|---|---|
| `make dev` | Run the API and the frontend |
| `make api`, `make web` | Run one of them |
| `make migrate`, `make migrate-down` | Apply migrations; roll back the last one |
| `make seed` | Load sample data and create the admin account |
| `make verify` | Run every CI gate locally |
| `make backend-test`, `make frontend-test` | Unit and integration tests |
| `make external-sync` | Sync external content once |

Database tests need `POSTGRES_URL`. They create and drop their own databases on
that server, and are skipped when it is not set.

## Documentation

| Document | Content |
|---|---|
| [Product requirements](docs/PRD.md) | Who it is for and what it must do |
| [Architecture](docs/ARCHITECTURE.md) | Components and data flow |
| [Decision records](docs/ADR/README.md) | Why it is built this way |
| [Data model](docs/DATA-MODEL.md), [data privacy](docs/DATA-PRIVACY.md) | Tables; personal data and retention |
| [API contract](docs/openapi.yaml) | OpenAPI 3 specification |
| [Design](docs/DESIGN.md) | UI patterns and components |
| [Performance](docs/PERFORMANCE.md) | Lighthouse, load test, database, limits in CI |
| [Deployment](docs/DEPLOYMENT.md), [checklist](docs/DEPLOYMENT_CHECKLIST.md) | Deploy, verify, roll back |
| [Runbooks](docs/RUNBOOKS.md) | Incidents, key rotation, recovery |
| [Backups](scripts/README.md) | Database backup and scheduling |
| [Security](SECURITY.md) | Access rules and vulnerability reporting |
| [Admin guide](docs/ADMIN_GUIDE.md) | Using the admin panel |
| [AI providers](docs/AI_PROVIDERS.md) | Set up, choose and test AI models; costs |
| [Analytics](docs/ANALYTICS_GUIDE.md), [personalization](docs/AI_PERSONALIZATION_GUIDE.md), [external content](docs/INTEGRATIONS_NOAHISME.md) | Feature guides |
| [Backend](backend/README.md), [frontend](frontend/README.md) | Developer notes per app |
| [Changelog](CHANGELOG.md), [roadmap](ROADMAP.md) | What shipped, what is next |
| [AGENTS.md](AGENTS.md) | Rules for AI coding assistants |

## License

No license file has been published yet, so default copyright applies.
