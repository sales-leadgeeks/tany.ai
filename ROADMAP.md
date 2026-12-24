# tany.ai Project Roadmap

This document outlines the strategic direction, upcoming milestones, and immediate tasks for the **tany.ai** platform. It serves as a living document to track progress from the current state towards future major releases.

## Current state

Shipped versions are described in [`CHANGELOG.md`](CHANGELOG.md). Work towards
v2.0.0 is tracked item by item in
[`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md).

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

### Ongoing / Cross-Cutting Concerns
- Increase overall test coverage (target: 80%+).
- Integrate performance monitoring and APM tools.
- Conduct accessibility audits (aiming for WCAG 2.1 AA compliance).
- Perform regular security audits and penetration testing.
- Maintain and continuously update project documentation.
