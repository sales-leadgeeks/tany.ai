-- One installation can serve several tenants: owners with their own site, content,
-- visitors and admins. Everything that exists belongs to the default tenant.
--
-- The column has the default tenant as its default, so the previous version of the
-- API keeps working during an update and after a rollback.

CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (name <> ''),
    -- Advanced by every change to the public content. Each API instance compares it.
    knowledge_version BIGINT NOT NULL DEFAULT 1,
    -- How strongly answers follow the owner's style, and when that data was built.
    personalization JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The site a visitor is on decides whose content they see.
CREATE TABLE tenant_domains (
    domain TEXT PRIMARY KEY CHECK (domain = LOWER(domain) AND domain <> ''),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE
);
CREATE INDEX idx_tenant_domains_tenant ON tenant_domains (tenant_id);

INSERT INTO tenants (id, name, knowledge_version, personalization) VALUES (
    '00000000-0000-0000-0000-000000000001',
    COALESCE((SELECT NULLIF(TRIM(name), '') FROM profile ORDER BY updated_at DESC LIMIT 1), 'Default'),
    COALESCE((SELECT version FROM knowledge_base_cache_version WHERE id = TRUE), 1),
    COALESCE((SELECT value FROM embedding_config WHERE key = 'personalization'), '{}'::jsonb)
);

DO $$
DECLARE
    owned TEXT;
BEGIN
    FOREACH owned IN ARRAY ARRAY[
        'users', 'profile', 'skills', 'services', 'projects', 'external_sources', 'external_items', 'embeddings',
        'leads', 'chat_sessions', 'chat_history', 'analytics_events', 'ai_usage', 'jobs'
    ] LOOP
        EXECUTE format(
            'ALTER TABLE %I ADD COLUMN tenant_id UUID NOT NULL DEFAULT ''00000000-0000-0000-0000-000000000001'' REFERENCES tenants (id) ON DELETE CASCADE',
            owned);
    END LOOP;
END $$;

-- What had to be unique in the installation only has to be unique within a tenant.
DROP INDEX idx_external_sources_base_url;
DROP INDEX idx_external_sources_name;
CREATE UNIQUE INDEX idx_external_sources_base_url ON external_sources (tenant_id, LOWER(base_url));
CREATE UNIQUE INDEX idx_external_sources_name ON external_sources (tenant_id, LOWER(name));
-- Two owners may well publish the same contact address.
DROP INDEX IF EXISTS idx_profile_email;

-- The lists of the admin panel. The older indexes without the tenant serve the
-- retention job, which covers all tenants.
CREATE INDEX idx_profile_tenant ON profile (tenant_id);
CREATE INDEX idx_users_tenant ON users (tenant_id);
CREATE INDEX idx_external_items_tenant ON external_items (tenant_id, published_at DESC NULLS LAST);
CREATE INDEX idx_embeddings_tenant ON embeddings (tenant_id, provider, model);
CREATE INDEX idx_leads_tenant ON leads (tenant_id, created_at DESC);
CREATE INDEX idx_chat_sessions_tenant ON chat_sessions (tenant_id, updated_at DESC);
CREATE INDEX idx_analytics_events_tenant ON analytics_events (tenant_id, timestamp DESC);
CREATE INDEX idx_ai_usage_tenant ON ai_usage (tenant_id, created_at);
CREATE INDEX idx_jobs_tenant ON jobs (tenant_id, kind, finished_at DESC);

-- A foreign key per tenant table is only cheap to follow on delete with an index.
CREATE INDEX idx_skills_tenant ON skills (tenant_id, "order");
CREATE INDEX idx_services_tenant ON services (tenant_id, "order");
CREATE INDEX idx_projects_tenant ON projects (tenant_id, "order");
CREATE INDEX idx_chat_history_tenant ON chat_history (tenant_id);
