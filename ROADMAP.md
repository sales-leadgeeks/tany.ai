# tany.ai Project Roadmap

What is planned, and what was. Shipped versions are described in
[`CHANGELOG.md`](CHANGELOG.md), requirements in [`docs/PRD.md`](docs/PRD.md).

## Current state

v2.0.0 completes every milestone below. How each item was verified is in
[`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md), and what still needs a
person is in [`docs/BLOCKERS.md`](docs/BLOCKERS.md).

## Known gaps

1. **No second factor for admins**, and sessions cannot be viewed one by one. See the
   [security review](docs/SECURITY-REVIEW.md).
2. **Sites are partly set up by hand.** Domains, certificates and further admins of a
   site need the operator. See [ADR-019](docs/ADR/019-multi-tenancy.md).
3. **The owner's content exists in one language.** The interface and the assistant speak
   two; descriptions are shown as written.

---

## Roadmap Milestones

### v1.4.0 - Developer Experience & Operations
*Focus: Stabilizing deployments and improving developer ergonomics.*
- [x] Dockerize the application (create `Dockerfile` for backend and `docker-compose.yml` for local development).
- [x] Generate and publish OpenAPI/Swagger documentation for all API endpoints.
- [x] Implement structured, consistent error codes across all endpoints.
- [x] Add automated database backup scripts and scheduling.
- [x] Improve health checks (distinguish between readiness and liveness, add dependency health checks).

### v1.5.0 - Chat Experience Enhancement
*Focus: Creating a more fluid and continuous user conversation experience.*
- [x] Implement streaming chat responses via Server-Sent Events (SSE) or WebSockets.
- [x] Add chat conversation persistence and build a history UI.
- [x] Support multiple concurrent chat sessions, private to each visitor.
- [x] Improve prompt engineering and context window management.

### v1.6.0 - AI Provider Flexibility
*Focus: Reducing vendor lock-in and supporting local execution.*
- [x] Introduce pluggable embedding providers (Google, OpenAI, local models).
- [x] Support additional LLM providers (Anthropic, OpenAI, Ollama for local execution).
- [x] Build a model selection UI in the admin settings dashboard.
- [x] Implement cost tracking per AI provider API call.

### v1.7.0 - Internationalization (i18n)
*Focus: Broadening the platform's reach to global users.*
- [x] Integrate an i18n framework for all UI strings.
- [x] Support multi-language prompt templates.
- [x] Implement locale-aware date, time, and number formatting.

### v2.0.0 - Multi-Tenant & Scale
*Focus: Transitioning to a scalable SaaS architecture.*
- [x] Redesign architecture for multi-tenancy (support multiple portfolios per instance).
- [x] Implement distributed job coordination (PostgreSQL advisory locks).
- [x] Ensure full support for horizontal scaling across multiple nodes.
- [x] Share API rate limits between instances (PostgreSQL).
- [x] Integrate a CDN for static asset delivery.

### Next
Ideas, not promises. The first three close the gaps above.
- [ ] A second factor for admins, and a list of active sessions.
- [ ] Invite further admins to a site from the panel.
- [ ] Translations for the owner's own texts.
- [ ] Drop the tables that v2.0.0 no longer uses: `knowledge_base_cache_version`,
      `embedding_config` and `analytics_summary`.
- [ ] Remove `/healthz` (from 2027-07-01).

### Ongoing
- Test coverage stays above the limits in CI: 80% per Go package, 70% of the frontend.
- WCAG 2.1 AA: axe and the keyboard test run on every push.
- Repeat the [security review](docs/SECURITY-REVIEW.md) before each major version.
