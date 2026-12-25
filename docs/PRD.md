# Product Requirements: tany.ai

This is the only product requirements document. What shipped when is in
[`CHANGELOG.md`](../CHANGELOG.md); what comes next is in [`ROADMAP.md`](../ROADMAP.md).

## 1. Summary

tany.ai is an AI representative for a freelancer or consultant. Visitors chat
with an assistant that answers from the owner's own data: profile, skills,
services, projects and synchronized external articles. The owner manages that
data in an admin panel and sees how visitors use the chat.

## 2. Problem

Portfolio sites are static. A potential client has to hunt for prices, relevant
experience and availability, and leaves when the answer is not obvious. The owner
answers the same introductory questions by email and does not know what visitors
wanted.

## 3. Users

| User | Goals | Frustrations |
|---|---|---|
| **Visitor**: founder, recruiter, technical manager | Judge fit quickly; get prices, timelines and relevant projects | Dense portfolios; questions the FAQ does not cover |
| **Owner (admin)** | Keep the assistant accurate with little effort; see demand; receive leads | Repeated manual updates; no view of what visitors care about |

## 4. Principles

- **Grounded.** Answers come from managed data. The assistant says when it does
  not know instead of inventing a price.
- **Low effort.** Editing the admin panel is the only step needed to change what
  the assistant says.
- **Private by default.** Store as little about visitors as possible. See
  [`DATA-PRIVACY.md`](DATA-PRIVACY.md).

## 5. Features

### 5.1 Public chat
- Conversational interface with streamed answers and conversation memory.
- Answers cover the whole knowledge base and work without the AI provider
  through a deterministic fallback.
- Personalized tone, with a weight the owner controls.
- Indonesian and English; the answer is in the language of the question.
- Visitors find their own conversations again without an account, and can send a
  contact request.

### 5.2 Admin panel
- Manage profile, skills, services and projects; reorder, activate and feature.
- Image upload to Supabase Storage or an S3-compatible service.
- Read, search, export and delete leads and conversations.
- Choose and test the AI models, with backups.

### 5.3 External content
- Sync projects and articles from allowlisted sites on a schedule or on demand.
- Respect `robots.txt`, `ETag` and `Last-Modified`; hide single items.

### 5.4 Personalization
- Knowledge-base embeddings in `pgvector`, with background re-indexing.

### 5.5 Analytics
- Chat volume, response time, success rate and leads, with configurable retention.
- Tokens and estimated cost of every AI call.

### 5.6 Access control
- Email and password login, short-lived access tokens and revocable refresh tokens.
- Every `/api/admin` route requires an admin role.

### 5.7 Several owners
- One installation can serve several owners, each with a domain, content, visitors and
  admins of their own. Off by default. See [ADR-019](ADR/019-multi-tenancy.md).

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Chat latency | First streamed token within 800 ms at p95, excluding provider queueing |
| Page load | Largest Contentful Paint under 2.5 s on the public page |
| Sync | A daily sync finishes in under 5 minutes |
| Security | Rate limits on login, chat, knowledge base and uploads; HTTPS only; exact-origin CORS |
| Visitor data | IP addresses are not stored. Chat text and leads are stored so the owner can read them, and deleted after a period that the owner can set, see [`DATA-PRIVACY.md`](DATA-PRIVACY.md) |
| Scale | Several API instances can share one database |
| Accessibility | WCAG 2.1 AA on public and admin pages |

## 7. Success metrics

- More than 4 chat turns per engaged visitor.
- Fewer than 2% of reviewed answers contain a claim that is not in the knowledge base.
- More qualified inquiries that start in the chat.
- 99.9% availability for the chat and the API.
- Less than 30 minutes per month spent maintaining content.

## 8. Out of scope

- Voice input and output.
- Native mobile applications.
- Payments or contract generation in the chat.
- Calendar booking.

## 9. Dependencies

- PostgreSQL 16 with `pgvector`.
- At least one AI provider for chat and, for personalization, one for embeddings.
- Supabase Storage or an S3-compatible service.
- A host for the Next.js app and one for the Go API.
- GitHub Actions for CI and the scheduled sync.

## 10. Risks

| Risk | Mitigation |
|---|---|
| The model invents facts | Grounded prompt, evaluation set, explicit "not available" instruction |
| A provider outage | Fallback answer built from the knowledge base |
| The external site changes its markup | Sync errors are reported in the admin panel and the workflow log |
| Chat abuse drives up cost | Rate limits, input limits and output token caps |
