CREATE INDEX IF NOT EXISTS embeddings_vector_idx
    ON embeddings
    USING ivfflat (vector)
    WITH (lists = 100);

ALTER TABLE embeddings
    DROP COLUMN IF EXISTS model,
    DROP COLUMN IF EXISTS provider;

DROP TABLE IF EXISTS ai_usage;
DROP TABLE IF EXISTS app_settings;
