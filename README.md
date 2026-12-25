# tany.ai

[![CI](https://github.com/sales-leadgeeks/tany.ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sales-leadgeeks/tany.ai/actions/workflows/ci.yml)

An AI representative for a freelancer or consultant. Visitors chat with an
assistant that answers from the owner's own data: profile, skills, services,
projects and synchronized articles. The owner manages that data in an admin
panel.

## Features

- **Public chat** with streamed answers, conversation memory and a fallback that
  works without an AI provider.
- **Admin panel** for the profile, skills, services and projects, with
  reordering, visibility and image upload.
- **External content sync** from allowlisted sites, on a schedule or on demand.
- **Personalization** with `pgvector` embeddings and an adjustable weight.
- **Analytics** for chat volume, response time, success rate and leads.
- **Privacy**: no stored IP addresses, configurable data retention.

## Stack

| Part | Technology |
|---|---|
| Backend | Go 1.27, Gin, sqlx, PostgreSQL 16 with `pgvector` |
| Frontend | Next.js 16, React 19, Tailwind CSS v4 |
| AI | Gemini, OpenAI, Anthropic or Ollama, with automatic fallback |
| Storage | Supabase Storage or any S3-compatible service |

## Quick start

You need [Go](https://go.dev/) 1.27, [Node.js](https://nodejs.org/) 22 and Docker
(only for the database).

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
   password from step 4.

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
