-- Goes back to one tenant. The data of every other tenant is DELETED; without the
-- column it would all show up on the default site.
DELETE FROM tenants WHERE id <> '00000000-0000-0000-0000-000000000001';

UPDATE knowledge_base_cache_version v SET version = GREATEST(v.version, t.knowledge_version) + 1, updated_at = NOW()
FROM tenants t WHERE t.id = '00000000-0000-0000-0000-000000000001';
INSERT INTO embedding_config (key, value)
SELECT 'personalization', personalization FROM tenants
WHERE id = '00000000-0000-0000-0000-000000000001' AND personalization <> '{}'::jsonb
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();

DROP INDEX idx_external_sources_base_url;
DROP INDEX idx_external_sources_name;

DO $$
DECLARE
    owned TEXT;
BEGIN
    FOREACH owned IN ARRAY ARRAY[
        'users', 'profile', 'skills', 'services', 'projects', 'external_sources', 'external_items', 'embeddings',
        'leads', 'chat_sessions', 'chat_history', 'analytics_events', 'ai_usage', 'jobs'
    ] LOOP
        EXECUTE format('ALTER TABLE %I DROP COLUMN tenant_id', owned);
    END LOOP;
END $$;

CREATE UNIQUE INDEX idx_external_sources_base_url ON external_sources (LOWER(base_url));
CREATE UNIQUE INDEX idx_external_sources_name ON external_sources (LOWER(name));
CREATE UNIQUE INDEX IF NOT EXISTS idx_profile_email ON profile (email);

DROP TABLE tenant_domains;
DROP TABLE tenants;
