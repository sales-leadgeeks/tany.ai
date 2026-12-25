CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type ON analytics_events (event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_provider ON analytics_events (provider);
CREATE INDEX IF NOT EXISTS idx_analytics_events_source ON analytics_events (source);
