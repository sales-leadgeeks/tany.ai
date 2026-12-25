# ADR-019: Several Owners in One Installation

- **Status:** Accepted
- **Introduced in:** v2.0.0

## Context

An installation served one owner: one profile, one knowledge base, one admin. Whoever
wants to offer tany.ai to several people had to run it once per person. The roadmap
asks for several portfolios per installation. Two things matter more than features:
nobody may ever see somebody else's data, and an installation with a single owner,
which is every installation today, must not notice.

## Decision

- **Shared tables with a `tenant_id`.** Every table with an owner's data has it, not
  null, with a foreign key and `ON DELETE CASCADE`. The migration gives existing rows
  to the *default tenant*, which has a fixed ID. The same ID is the column's default, so
  the previous version of the API keeps working during an update, and after a rollback
  **while there is one tenant**. It has no idea of tenants and would mix the data of
  several; the [deployment guide](../DEPLOYMENT.md#6-rollback) says what to do then.
- **Off by default.** Without `MULTI_TENANT=true` everything belongs to the default
  tenant, no domain has to be configured, and the panel shows nothing about sites.
- **The site decides for visitors.** Public requests belong to the tenant whose domain
  is the host of the `Origin` header, or of the address when there is no `Origin`.
  Browsers send it by themselves; the web server sets it when it loads the page. An
  unknown domain gets `404`, never the default tenant. The header can be forged, which
  is harmless: it only chooses between sites whose content is public anyway.
- **The account decides for admins.** An email address belongs to one account in the
  installation, and the account to one tenant. The API looks it up with the session on
  every request, whatever site the request comes from.
- **Two roles.** `admin` runs the installation: tenants and AI models. `tenant_admin`
  manages the content and the visitors of one tenant. AI models are shared because
  their keys and their bills are; the usage is recorded per tenant.
- **The tenant travels in the context.** Repositories read it from there and have it as
  a condition in every query. Without a tenant it is the zero UUID, which owns nothing
  and which the foreign key refuses, so a mistake shows as missing data, not as
  somebody else's.
- **Jobs run per tenant**, with a lock each. Retention covers all tenants with one policy.

**How isolation is tested**

1. `internal/tenant/queries_test.go` reads every SQL statement in the source code and
   fails when one touches a table with a `tenant_id` without naming it. The tables
   come from the database, so a new one is covered at once.
2. `internal/repos/content_repo_test.go` tries every operation of every repository on
   another tenant's rows.
3. `internal/server/isolation_test.go` fills two tenants through the real API and goes
   through the router's own list of routes: every list, report and export, and every
   route with an ID. A new route without test data makes it fail.

## Consequences

- **Positive:** One deployment, one update and one backup for all owners.
- **Negative:** Isolation depends on the application. The three tests above exist
  because of that.
- **Negative:** Domains and certificates of new sites are still set up by hand, and a
  second admin for a site can only be added in the database.
- The knowledge base has a rate limit per site and address, because the web server
  loads the pages of all sites from one address.
- The web server keeps copies of the knowledge base and reuses them when the API fails.
  With several sites a copy lives for an hour at most, so that a deleted site ends.
- **Limitation:** Uploaded images of a deleted tenant stay in the object storage, like
  those of any deleted record.
- `knowledge_base_cache_version` and `embedding_config` moved into `tenants`. They stay
  for rollbacks and can be dropped in the next release, together with
  `analytics_summary`, which nothing ever read.

## Alternatives Considered

- **Row-level security in PostgreSQL:** a second line of defence, but it needs the tenant
  set on the connection before every query, which does not fit pooled connections
  without a transaction per request. Database owners and superusers bypass it, and
  that is the account most small installations use. It can be added later on the same
  columns.
- **A schema or database per tenant:** strong isolation, but migrations and connections
  multiply with every owner.
- **The tenant in the path or in a subdomain only:** owners want their own domain.
