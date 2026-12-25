-- With 350,000 events no report used these: each column has a handful of values, and
-- every query also has a tenant and a period. They only made each chat slower to record.
DROP INDEX IF EXISTS idx_analytics_events_event_type;
DROP INDEX IF EXISTS idx_analytics_events_provider;
DROP INDEX IF EXISTS idx_analytics_events_source;
