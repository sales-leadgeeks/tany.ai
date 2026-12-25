# tany.ai Architecture

## System Overview
`tany.ai` is a monorepo application structured into two main components:
- `backend/` - Built with Go 1.27 and Gin HTTP API framework.
- `frontend/` - Built with Next.js 16 (App Router), React 19, and Tailwind CSS.

### High-Level System Architecture

```mermaid
flowchart TD
    User([User / Client])
    Admin([Admin User])
    
    subgraph Frontend [Frontend - Next.js]
        WebUI[Web UI]
        AdminUI[Admin Dashboard]
    end
    
    subgraph Backend [Backend - Go]
        API[API Server]
        Auth[Auth Service]
        Chat[Chat / AI Service]
        AdminService[Admin Services]
        Ingest[Ingest / Crawl Service]
        Jobs[Background Jobs]
    end
    
    subgraph Storage [Data Layer]
        DB[(PostgreSQL\npgvector, pgcrypto)]
        S3[(Object Storage\nS3 / Supabase)]
    end
    
    User --> WebUI
    Admin --> AdminUI
    WebUI --> API
    AdminUI --> API
    
    API --> Auth
    API --> Chat
    API --> AdminService
    
    AdminService --> DB
    AdminService --> S3
    
    Chat --> DB
    Ingest --> DB
    Jobs --> Ingest
```

## Backend Architecture

The backend is written in Go and uses Gin for HTTP routing. It is organized into clear domains following standard Go project layouts.

### Entry Points (`cmd/`)
- `cmd/api/main.go`: Main API server running Gin on port 8080.
- `cmd/migrate/main.go`: Database migration runner.
- `cmd/seed/main.go`: Database seeder.
- `cmd/external-sync/main.go`: CLI for syncing external sources.

### Internal Package Structure
The `internal/` directory encapsulates all application logic:
- `config/`: Environment variable based configuration.
- `db/`: PostgreSQL connection handling using `pgx/v5` and `sqlx`.
- `models/`: Data structs including User, Profile, Skill, Service, Project, ExternalSource, ChatHistory, Analytics, Embedding, and JSONB.
- `repos/`: Data access layer (UserRepo, ProjectRepo, ServiceRepo, SkillRepo).
- `handlers/`: HTTP request handlers mapped to specific domains (`auth/`, `admin/`, chat, health).
- `services/`: Business logic.
  - `kb/`: Knowledge Base aggregation with single-flight caching, ETag, and distributed invalidation.
  - `prompt/`: Grounded prompt construction in Indonesian and English with a rune limit on the question and on the whole prompt.
  - `prompt/personalization.go`: Persona augmentation via vector search.
  - `ingest/`: External site crawling (sitemap, HTML) with SSRF protection, robots.txt compliance, and content hashing.
- `embedding/`: Vector embedding service and pgvector repository.
- `analytics/`: Visitor events, and tokens and costs of AI calls.
- `retention/`: Daily deletion of expired chats, leads, analytics and refresh tokens.
- `tenant/`: Which owner a request acts for, see [ADR-019](ADR/019-multi-tenancy.md).
- `health/`: Probes, and background checks of storage and the AI provider.
- `logging/`, `metrics/`, `tracing/`: Telemetry without personal data.
- `testdb/`: Throwaway migrated databases for integration tests.
- `auth/`: JWT token lifecycle and bcrypt password hashing.
- `middleware/`: Common HTTP middleware (RequestID, CORS, Logging, Recovery, Rate Limiting, Auth).
- `storage/`: Object storage interface with Supabase and S3 drivers.
- `jobs/`: Background jobs, coordinated between instances by PostgreSQL advisory locks.
- `ratelimit/`: Request limits, in memory or shared through PostgreSQL.
- `ai/`: Chat and embedding providers (Gemini, OpenAI, Anthropic, Ollama, Leapcell, mock), the fallback chain, token budgets and prices.
- `assistant/`: Which models are used: combines the settings of the admin panel with the configured keys, and records every call.
- `server/`: Route registration, dependency injection, and middleware setup.

### Backend Dependency Graph

```mermaid
flowchart TD
    cmd/api/main.go --> internal/server
    internal/server --> internal/handlers
    internal/server --> internal/middleware
    
    internal/handlers --> internal/services
    internal/handlers --> internal/repos
    internal/handlers --> internal/auth
    internal/handlers --> internal/analytics
    
    internal/services --> internal/repos
    internal/services --> internal/ai
    internal/services --> internal/embedding
    internal/services --> internal/storage
    
    internal/embedding --> internal/repos
    
    internal/repos --> internal/db
    internal/db --> internal/models
```

### API Routes
- **Operations:** `/livez`, `/readyz`, `/metrics` (with a token), and `/healthz`, which is deprecated.
- **Public:** `POST /api/v1/chat` and `POST /api/v1/chat/stream` (SSE; both rate limited, with multi-turn memory via `chatId`), `GET /api/v1/knowledge-base` (ETag cached), the visitor's own conversations under `/api/v1/chats`, and contact requests with `POST /api/v1/leads`.
- **Auth:** `/api/auth/login`, `/refresh`, `/logout`, `/logout-all`, `/password`.
- **Admin (JWT, role `admin` or `tenant_admin`):** Leads and chat logs with CSV export; Profile, Skills, Services, Projects CRUD; External Integration Sync; Personalization Tuning; Analytics; Uploads; job status.
- **Installation (role `admin`):** AI settings and tenants.
- The full contract, including request/response schemas, is in [`openapi.yaml`](openapi.yaml).

## Frontend Architecture

The frontend is a Next.js App Router application providing both the public portfolio and the protected admin dashboard.

### Pages (App Router)
- `/`, `/en`: Public homepage (Knowledge base, chat widget, portfolio, services, contact).
- `/login`: Admin login interface.
- `/admin/*`: Protected dashboard pages for Profile, Skills, Services, Projects, Leads, Conversations, Integrations, AI Settings, Personalization, Analytics, Sites, and Settings.

### Component Library
Organized cleanly into domain-specific components:
- **Admin:** Management forms, dashboards, and configuration panels.
- **Chat:** Chat window and bubbles.
- **Home:** Portfolio showcase and service grids.
- **UI:** Decoration of the public page. Shared controls live in `components/admin/ui`.

### API Integration & Auth Flow
API calls are managed through domain-specific clients (`admin-api.ts`, `auth-api.ts`, etc.) using a base fetch wrapper (`api-client.ts`) that handles token injection. Zod schemas validate form inputs.

#### Authentication Flow

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Backend API
    participant DB
    
    User->>Frontend: Submit Login Credentials
    Frontend->>Backend API: POST /api/auth/login
    Backend API->>DB: Verify user & password
    DB-->>Backend API: Valid credentials
    Backend API-->>Frontend: Set HttpOnly Refresh Cookie + Return Access Token
    Frontend->>Frontend: Store Access Token in HttpOnly Cookie
    
    User->>Frontend: Request Admin Page
    Frontend->>Frontend: Validate JWT via Middleware
    
    alt Token Expired
        Frontend->>Backend API: POST /api/auth/refresh
        Backend API->>DB: Validate Refresh Cookie
        Backend API-->>Frontend: New Access Token
    end
    
    Frontend->>Backend API: Authenticated API Request (Header: Bearer Token)
    Backend API-->>Frontend: Data Response
```

## Data Layer & Cache

### Database
- **PostgreSQL** heavily utilizes extensions like `pgcrypto` and `pgvector` for secure storage and AI similarity search.
- Every table is described in [`DATA-MODEL.md`](DATA-MODEL.md); migrations are in `backend/migrations/`.

### Cache Architecture & Data Flow

To ensure high performance and low latency, a robust caching layer is implemented:
- In-memory Knowledge Base (KB) cache per tenant (default 60s TTL).
- Single-flight locking to prevent thundering herd problems on DB queries.
- ETag and `Cache-Control` headers for browsers and CDNs, and `X-Cache` for debugging.
- Every change raises `tenants.knowledge_version`. Each instance compares it on every read, so all of them see a change at once. See [ADR-005](ADR/005-knowledge-base-cache.md).

#### Data Flow: Admin Update to Chat Response

```mermaid
sequenceDiagram
    participant Admin
    participant API
    participant DB (Version Table)
    participant KB Cache
    participant Chat Service
    participant User
    
    Admin->>API: Update Project/Skill (POST/PUT)
    API->>DB (Version Table): Update data & Bump KB Cache Version
    API-->>Admin: Success
    
    User->>API: POST /api/v1/chat (or GET the KB)
    API->>KB Cache: Check current cache version
    KB Cache->>DB (Version Table): Is local cache stale?
    
    alt Cache Stale
        DB (Version Table)-->>KB Cache: Yes, new version available
        KB Cache->>DB (Version Table): Fetch latest data
        KB Cache->>KB Cache: Rebuild In-Memory Cache
    end
    
    KB Cache-->>Chat Service: Provide Grounded Context
    Chat Service->>API: Generate AI Response
    API-->>User: Chat Reply
```

## Security Posture

The access rules and controls are in [`SECURITY.md`](../SECURITY.md).

- **Authentication:** Short-lived access JWTs (15min) and HttpOnly Secure cookies for refresh tokens (7 days).
- **Network Security:** CORS with exact origin matching, CSP, HSTS, X-Frame-Options headers. No trusted proxy by default.
- **Tenants:** Every query names the owner of the data. See [ADR-019](ADR/019-multi-tenancy.md).
- **Protection:** Rate limiting on critical endpoints (login, chat, KB, uploads). SSRF protection for external crawling. File upload MIME validation and SVG sanitization.
