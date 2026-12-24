CREATE INDEX IF NOT EXISTS idx_chat_sessions_ip_hash ON chat_sessions (ip_hash, updated_at DESC);
DROP INDEX IF EXISTS idx_chat_sessions_owner;
ALTER TABLE chat_sessions DROP COLUMN IF EXISTS owner_hash;
