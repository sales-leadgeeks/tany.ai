-- The removed IP addresses are not restored on purpose.
DROP INDEX IF EXISTS idx_chat_history_created_at;
DROP INDEX IF EXISTS idx_chat_sessions_updated_at;
