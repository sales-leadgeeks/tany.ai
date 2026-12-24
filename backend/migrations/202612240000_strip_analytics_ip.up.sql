-- Chat analytics stored the raw client IP in metadata. The application no
-- longer writes it (docs/DATA-PRIVACY.md); remove what is already there.
-- Idempotent, so it can be re-run by hand if an old instance kept writing.
UPDATE analytics_events
SET metadata = metadata - 'ip'
WHERE metadata ? 'ip';

-- The retention job deletes by these columns.
CREATE INDEX IF NOT EXISTS idx_chat_sessions_updated_at ON chat_sessions (updated_at);
CREATE INDEX IF NOT EXISTS idx_chat_history_created_at ON chat_history (created_at);
