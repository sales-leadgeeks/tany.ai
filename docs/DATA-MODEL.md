# Data model

PostgreSQL 16 with `pgcrypto` and `pgvector`. The SQL files in
`backend/migrations/` are the source of truth for columns and types. This page
explains what each table is for. **PII** marks columns that hold personal data;
retention is described in [`DATA-PRIVACY.md`](DATA-PRIVACY.md).

## Relationships

```mermaid
erDiagram
    users ||--o{ user_roles : has
    users ||--o{ refresh_tokens : owns
    chat_sessions ||--o{ chat_history : contains
    external_sources ||--o{ external_items : provides
    services |o..o| embeddings : "ref_id (no FK)"
    projects |o..o| embeddings : "ref_id (no FK)"
    external_items |o..o| embeddings : "ref_id (no FK)"
```

`profile`, `skills`, `leads` and the analytics tables have no foreign keys.

## Knowledge base

These tables feed the public site and the assistant. `internal/services/kb`
reads all of them; `internal/repos` writes them.

| Table | Purpose | Notes |
|---|---|---|
| `profile` | The owner's public profile | One row. **PII** (owner, public by design): `name`, `bio`, `email`, `phone`, `location`, `avatar_url` |
| `skills` | Ordered skill tags | |
| `services` | Offers with price range and duration | Only `is_active` rows are public |
| `projects` | Portfolio entries | `tech_stack` is `TEXT[]`; `price_label` and `budget_label` are free text |
| `external_sources` | Sites to synchronize | `etag` and `last_modified` make syncs conditional |
| `external_items` | Synchronized projects, services and posts | Unique per source and lower-cased `url`. `visible` survives a re-sync. Deleted with their source |
| `knowledge_base_cache_version` | One counter that tells every API instance its cache is stale | Always exactly one row |

## Chat

| Table | Purpose | Notes |
|---|---|---|
| `chat_sessions` | One conversation | **PII**: `title` (start of the first question). `owner_hash` is the SHA-256 of the visitor's random token, or empty until a browser claims the conversation. `ip_hash` is always empty and kept only for rollback |
| `chat_history` | One question and its answer | **PII**: `user_input`, `response_text`. Deleted with the session. `prompt` stays empty; only `prompt_hash` and `prompt_length` are stored |

The foreign key from `chat_history` is `NOT VALID`: rows written before sessions
existed have no parent. New rows are checked.

## Leads and analytics

| Table | Purpose | Notes |
|---|---|---|
| `leads` | Contact requests from the public form | **PII**: `name`, `email`, `message` |
| `analytics_events` | One row per chat or lead event | Written only when analytics is enabled. **PII**: `user_agent`. `metadata` holds the session ID and measurements, never an IP address |
| `analytics_summary` | Daily totals per provider | Derived from `analytics_events` |
| `ai_usage` | One row per call to an AI provider: task, model, outcome, tokens, estimated cost | Written even when analytics is disabled. No text and nothing that identifies a visitor. `cost_usd` is `NULL` when the price is unknown |

## Accounts

| Table | Purpose | Notes |
|---|---|---|
| `users` | Admin accounts | **PII**: `email`, `name`. `password_hash` is bcrypt. Raising `session_version` invalidates all access tokens |
| `user_roles` | Roles per user | The API requires `admin` for `/api/admin` |
| `refresh_tokens` | Active and revoked refresh tokens | Stores the SHA-256 hash, never the token. `family_id` groups the tokens of one sign-in; `rotated_at` tells an exchanged token from an ended one |
| `jobs` | Outcome of background jobs | No personal data. Deleted after 30 days. An advisory lock, not this table, decides who may run |
| `rate_limits` | Rate-limit counters, only with `RATE_LIMIT_STORE=postgres` | The key is an HMAC of the rule and the client. Unlogged: emptied by a crash |
| `login_throttle` | Recent sign-in attempts per account | The key is the SHA-256 hash of the address that was typed |

## Personalization

| Table | Purpose | Notes |
|---|---|---|
| `embeddings` | Knowledge-base text and its 1536-dimension vector | `provider` and `model` say which model computed it; a search only compares vectors of the selected one ([ADR-016](ADR/016-embedding-dimensions.md)). Rebuilt as a whole by a re-index. `ref_id` points at a service, project or external item without a foreign key |
| `embedding_config` | Key/value settings: weight, last re-index, last reset | |

`schema_migrations` belongs to golang-migrate.

## Changing the schema

1. Add a pair of files named `YYYYMMDDHHMM_description.{up,down}.sql`. Never edit
   an applied migration.
2. Prefer additive changes so the previous API version keeps working.
3. `go test ./internal/db` runs every migration up, down and up again on the
   server in `POSTGRES_URL`.
4. Update this page, and [`DATA-PRIVACY.md`](DATA-PRIVACY.md) when the change
   touches personal data.
