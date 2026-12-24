package retention

import (
	"context"
	"testing"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

const oldAge = "100 days"

func seedRows(t *testing.T, db *sqlx.DB) {
	t.Helper()
	for _, statement := range []string{
		`INSERT INTO chat_sessions (id, title, updated_at) VALUES
			('00000000-0000-0000-0000-000000000001', 'old', NOW() - INTERVAL '` + oldAge + `'),
			('00000000-0000-0000-0000-000000000002', 'active', NOW())`,
		// The active session keeps its old messages too.
		`INSERT INTO chat_history (chat_id, user_input, model, prompt, prompt_hash, prompt_length, response_text, created_at) VALUES
			('00000000-0000-0000-0000-000000000001', 'q', 'm', '', '', 0, 'a', NOW() - INTERVAL '` + oldAge + `'),
			('00000000-0000-0000-0000-000000000002', 'q', 'm', '', '', 0, 'a', NOW() - INTERVAL '` + oldAge + `')`,
		`INSERT INTO leads (name, created_at) VALUES ('old', NOW() - INTERVAL '` + oldAge + `'), ('new', NOW())`,
		`INSERT INTO analytics_events (event_type, timestamp) VALUES ('chat', NOW() - INTERVAL '` + oldAge + `'), ('chat', NOW())`,
		`INSERT INTO analytics_summary (date) VALUES ((NOW() - INTERVAL '` + oldAge + `')::date), (NOW()::date)`,
		`INSERT INTO users (id, email, password_hash) VALUES ('00000000-0000-0000-0000-00000000000a', 'a@example.com', 'x')`,
		`INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES
			(gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'expired', NOW() - INTERVAL '1 hour'),
			(gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'valid', NOW() + INTERVAL '1 hour')`,
		`INSERT INTO rate_limits (key, full_at) VALUES ('old', NOW() - INTERVAL '1 minute'), ('new', NOW() + INTERVAL '1 hour')`,
		`INSERT INTO login_throttle (account_hash, attempts, last_attempt_at) VALUES ('old', 3, NOW() - INTERVAL '2 days'), ('new', 1, NOW())`,
	} {
		_, err := db.Exec(statement)
		require.NoError(t, err)
	}
}

func count(t *testing.T, db *sqlx.DB, table string) int {
	t.Helper()
	var total int
	require.NoError(t, db.Get(&total, "SELECT COUNT(*) FROM "+table))
	return total
}

func TestRunDeletesOnlyExpiredRows(t *testing.T) {
	db := testdb.New(t)
	seedRows(t, db)

	service := New(db, Policy{ChatDays: 90, LeadDays: 90, AnalyticsDays: 90})
	deleted, err := service.Run(context.Background())
	require.NoError(t, err)
	require.Equal(t, map[string]int64{"chat": 1, "leads": 1, "analytics": 2, "refresh_tokens": 1, "login_throttle": 1, "rate_limits": 1}, deleted)

	for _, table := range []string{"chat_sessions", "chat_history", "leads", "analytics_events", "analytics_summary", "refresh_tokens", "login_throttle", "rate_limits"} {
		require.Equal(t, 1, count(t, db, table), table)
	}

	deleted, err = service.Run(context.Background())
	require.NoError(t, err)
	require.Equal(t, map[string]int64{"chat": 0, "leads": 0, "analytics": 0, "refresh_tokens": 0, "login_throttle": 0, "rate_limits": 0}, deleted, "a second run is a no-op")
}

func TestRunKeepsDataWhenPeriodIsZero(t *testing.T) {
	db := testdb.New(t)
	seedRows(t, db)

	_, err := New(db, Policy{}).Run(context.Background())
	require.NoError(t, err)
	for _, table := range []string{"chat_sessions", "chat_history", "leads", "analytics_events"} {
		require.Equal(t, 2, count(t, db, table), table)
	}
}

func TestRunReportsErrorsAndContinues(t *testing.T) {
	db := testdb.New(t)
	seedRows(t, db)
	_, err := db.Exec(`DROP TABLE leads`)
	require.NoError(t, err)

	deleted, err := New(db, Policy{ChatDays: 90, LeadDays: 90, AnalyticsDays: 90}).Run(context.Background())
	require.ErrorContains(t, err, "retention leads")
	require.Equal(t, int64(2), deleted["analytics"])
}

func TestStartRunsImmediatelyAndStops(t *testing.T) {
	db := testdb.New(t)
	seedRows(t, db)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	New(db, Policy{LeadDays: 90}).Start(ctx, time.Hour)
	require.Eventually(t, func() bool { return count(t, db, "leads") == 1 }, 5*time.Second, 20*time.Millisecond)
}
