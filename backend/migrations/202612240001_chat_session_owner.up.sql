-- Conversations belong to the browser that started them. owner_hash is the
-- SHA-256 of a random token that browser keeps; it reveals nothing about the
-- visitor. Existing rows stay unowned ('') and are claimed by the first browser
-- that presents both the conversation ID and a token.
ALTER TABLE chat_sessions
    ADD COLUMN IF NOT EXISTS owner_hash TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_chat_sessions_owner
    ON chat_sessions (owner_hash, updated_at DESC)
    WHERE owner_hash <> '';

-- ip_hash is always empty since 202611170000; nothing reads it. The column stays
-- so the previous API version keeps working.
DROP INDEX IF EXISTS idx_chat_sessions_ip_hash;
