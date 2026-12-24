-- Background jobs, so their outcome survives a restart and every API instance
-- can report it. An advisory lock, not this table, decides who may run.
CREATE TABLE IF NOT EXISTS jobs (
    id          UUID PRIMARY KEY,
    kind        TEXT NOT NULL,
    status      TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    result      JSONB,
    error       TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_kind_finished_at ON jobs (kind, finished_at DESC);
