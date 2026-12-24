-- Shared rate-limit counters (RATE_LIMIT_STORE=postgres). Unlogged: losing them
-- in a crash only resets the limits, and writes stay cheap.
CREATE UNLOGGED TABLE IF NOT EXISTS rate_limits (
    -- Keyed hash of the rule and the client. Not reversible without JWT_SECRET.
    key     TEXT PRIMARY KEY,
    -- When the client's allowance is complete again; the row is useless after.
    full_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_full_at ON rate_limits (full_at);
