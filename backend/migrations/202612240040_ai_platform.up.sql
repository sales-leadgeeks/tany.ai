-- Settings that admins change at run time. API keys are never stored here.
CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per call to an AI provider. It holds no text and nothing that
-- identifies a visitor or a conversation.
CREATE TABLE ai_usage (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    task TEXT NOT NULL CHECK (task IN ('chat', 'embedding', 'test')),
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'cancelled')),
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    cached_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    thought_tokens INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    -- NULL when the price of the model is unknown.
    cost_usd NUMERIC(14, 8)
);

CREATE INDEX ai_usage_created_at_idx ON ai_usage (created_at);

-- Vectors of different models cannot be compared. Rows from before this
-- migration do not say which model computed them, so they are left out of
-- searches until the next reindex replaces them.
ALTER TABLE embeddings
    ADD COLUMN provider TEXT NOT NULL DEFAULT '',
    ADD COLUMN model TEXT NOT NULL DEFAULT '';

-- The approximate index was built for another distance than the search uses. A
-- knowledge base has some hundred rows at most, where an exact scan takes less
-- than a millisecond and never misses a match.
DROP INDEX IF EXISTS embeddings_vector_idx;
