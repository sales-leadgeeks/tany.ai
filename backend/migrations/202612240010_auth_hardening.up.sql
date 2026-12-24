-- Rotating a refresh token keeps it in the same family. Presenting a rotated
-- token again means it was copied, and ends the whole family.
ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS family_id UUID NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS session_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Set by rotation only. A token that was ended on purpose has revoked = TRUE
    -- and no rotated_at.
    ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ;

UPDATE refresh_tokens SET session_started_at = created_at;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens (family_id);

-- Access tokens carry this number; raising it invalidates all of them at once.
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;

-- Login attempts per account, across addresses and API instances. The key is a
-- hash, because people type passwords into the email field by mistake.
CREATE TABLE IF NOT EXISTS login_throttle (
    account_hash    TEXT PRIMARY KEY,
    attempts        INTEGER NOT NULL,
    last_attempt_at TIMESTAMPTZ NOT NULL,
    locked_until    TIMESTAMPTZ
);
