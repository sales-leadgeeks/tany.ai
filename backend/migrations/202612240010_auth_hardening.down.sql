DROP TABLE IF EXISTS login_throttle;
ALTER TABLE users DROP COLUMN IF EXISTS session_version;
DROP INDEX IF EXISTS idx_refresh_tokens_family_id;
ALTER TABLE refresh_tokens
    DROP COLUMN IF EXISTS rotated_at,
    DROP COLUMN IF EXISTS session_started_at,
    DROP COLUMN IF EXISTS family_id;
