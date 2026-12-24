package repos_test

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestLoginThrottleLocksAndBacksOff(t *testing.T) {
	ctx := context.Background()
	db := testdb.New(t)
	throttle := repos.NewLoginThrottle(db)
	// Moves the account's clock back instead of waiting.
	pass := func(d time.Duration) {
		_, err := db.Exec(`UPDATE login_throttle SET last_attempt_at = last_attempt_at - make_interval(secs => $1), locked_until = locked_until - make_interval(secs => $1)`, d.Seconds())
		require.NoError(t, err)
	}
	begin := func(email string) time.Duration {
		wait, err := throttle.Begin(ctx, email)
		require.NoError(t, err)
		return wait
	}

	for range 5 {
		require.Zero(t, begin("admin@example.com"))
	}
	require.InDelta(t, 30, begin("Admin@Example.com ").Seconds(), 1, "same account, however it is typed")
	require.Zero(t, begin("other@example.com"), "other accounts are not affected")

	pass(31 * time.Second)
	require.Zero(t, begin("admin@example.com"))
	require.InDelta(t, 60, begin("admin@example.com").Seconds(), 1)

	for range 10 {
		pass(15*time.Minute + time.Second)
		require.Zero(t, begin("admin@example.com"))
	}
	require.InDelta(t, 15*60, begin("admin@example.com").Seconds(), 1, "a lock never exceeds the cap")

	pass(61 * time.Minute)
	require.Zero(t, begin("admin@example.com"))
	require.Zero(t, begin("admin@example.com"), "old attempts are forgotten")

	for range 5 {
		_, _ = throttle.Begin(ctx, "admin@example.com")
	}
	require.NotZero(t, begin("admin@example.com"))
	require.NoError(t, throttle.Succeed(ctx, "admin@example.com"))
	require.Zero(t, begin("admin@example.com"))
}

func TestLoginThrottleCountsParallelAttempts(t *testing.T) {
	throttle := repos.NewLoginThrottle(testdb.New(t))
	var allowed atomic.Int32
	var wg sync.WaitGroup
	for range 40 {
		wg.Go(func() {
			if wait, err := throttle.Begin(context.Background(), "admin@example.com"); err == nil && wait == 0 {
				allowed.Add(1)
			}
		})
	}
	wg.Wait()
	require.EqualValues(t, 5, allowed.Load())
}
