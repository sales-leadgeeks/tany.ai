# tany.ai backend

The Go API: knowledge base, chat, sign-in and everything the admin panel does. How to
run it from nothing is in the [main README](../README.md#quick-start).

## Where things are

| Path | Content |
|---|---|
| `cmd/api` | The server |
| `cmd/migrate` | `up`, `down`, `version`, `force` |
| `cmd/seed` | Sample data and the first admin account |
| `cmd/external-sync` | Synchronizes external sites once, for a schedule |
| `cmd/eval` | Checks the assistant's answers, see [AI providers](../docs/AI_PROVIDERS.md) |
| `internal/server` | Routes and dependencies. Start reading here |
| `internal/handlers` | HTTP; `internal/repos` has the SQL |
| `internal/services/kb`, `internal/services/prompt` | What the assistant knows, and how it is told |
| `internal/assistant`, `internal/ai` | Which model answers, and how to talk to it |
| `internal/tenant` | Which owner a request belongs to |
| `migrations` | The schema, see [data model](../docs/DATA-MODEL.md) |

The other packages are described in [ARCHITECTURE.md](../docs/ARCHITECTURE.md), and the
rules for changes in [AGENTS.md](../AGENTS.md).

## Configuration

Only environment variables. [`.env.example`](.env.example) lists all of them with their
defaults. The API refuses to start with a setting it does not understand.

## Tests

```bash
export POSTGRES_URL='postgres://postgres:postgres@localhost:5432/tanyai_dev?sslmode=disable'
go test ./... -race
```

Database tests create their own database on that server and drop it again. Without
`POSTGRES_URL` they are skipped. Some tests guard the whole code base:

- every route is in [`openapi.yaml`](../docs/openapi.yaml), and the other way round;
- every SQL statement on an owner's data names the tenant;
- no route runs a query per row;
- every migration works up, down and up again;
- every log call passes a context.

## Seeding

`make seed` can run again at any time. It restores the sample data and never changes an
existing account. `ADMIN_BOOTSTRAP_PASSWORD` is needed only while there is no admin.
`SEED_DATA_PATH` points to a directory with other JSON files of the same names as in
`internal/seed/data`.

## The API

The contract is [`openapi.yaml`](../docs/openapi.yaml); what may change and how is in
[ADR-018](../docs/ADR/018-api-versioning.md).

- Success is `{ "data": … }`, or `{ items, page, limit, total }` for a list. Failure is
  `{ "error": { code, message, details } }`.
- `/api/admin` needs `Authorization: Bearer <access token>` from `POST /api/auth/login`.
- A sync or a re-index answers `202` with a `jobId`; ask `GET /api/admin/jobs/{id}` for
  its result. A second one at the same time gets `409`.
