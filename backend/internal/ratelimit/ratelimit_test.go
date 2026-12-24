package ratelimit

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// forEachStore runs a test against both stores. pass makes time go by.
func forEachStore(t *testing.T, test func(t *testing.T, store Store, pass func(time.Duration))) {
	t.Run("memory", func(t *testing.T) {
		store, now := NewMemory(), time.Now()
		store.now = func() time.Time { return now }
		test(t, store, func(d time.Duration) { now = now.Add(d) })
	})
	t.Run("postgres", func(t *testing.T) {
		db := testdb.New(t)
		test(t, NewPostgres(db), func(d time.Duration) {
			_, err := db.Exec(`UPDATE rate_limits SET full_at = full_at - make_interval(secs => $1)`, d.Seconds())
			require.NoError(t, err)
		})
	})
}

func TestStoreAllowsBurstThenOnePerInterval(t *testing.T) {
	forEachStore(t, func(t *testing.T, store Store, pass func(time.Duration)) {
		rule := Per("chat", 6, time.Hour, 3)
		take := func(key string) time.Duration {
			wait, err := store.Take(context.Background(), key, rule)
			require.NoError(t, err)
			return wait
		}
		for range 3 {
			require.Zero(t, take("a"))
		}
		require.InDelta(t, 10*time.Minute, take("a"), float64(5*time.Second))
		require.InDelta(t, 10*time.Minute, take("a"), float64(5*time.Second), "a refused request costs nothing")
		require.Zero(t, take("b"), "clients do not affect each other")

		pass(11 * time.Minute)
		require.Zero(t, take("a"))
		require.NotZero(t, take("a"))

		pass(24 * time.Hour)
		for range 3 {
			require.Zero(t, take("a"), "the allowance never exceeds the burst")
		}
		require.NotZero(t, take("a"))
	})
}

func TestStoreCountsParallelRequests(t *testing.T) {
	forEachStore(t, func(t *testing.T, store Store, _ func(time.Duration)) {
		rule := Per("chat", 1, time.Hour, 5)
		var allowed atomic.Int32
		var wg sync.WaitGroup
		for range 50 {
			wg.Go(func() {
				if wait, err := store.Take(context.Background(), "a", rule); err == nil && wait == 0 {
					allowed.Add(1)
				}
			})
		}
		wg.Wait()
		require.EqualValues(t, 5, allowed.Load())
	})
}

func TestMemoryForgetsIdleClients(t *testing.T) {
	store, now := NewMemory(), time.Now()
	store.now = func() time.Time { return now }
	rule := Per("chat", 1, time.Second, 1)
	for _, key := range []string{"a", "b", "c"} {
		_, _ = store.Take(context.Background(), key, rule)
	}
	now = now.Add(2 * sweepInterval)
	_, _ = store.Take(context.Background(), "d", rule)
	require.Len(t, store.full, 1)
}

type recordingStore struct {
	keys []string
	err  error
}

func (s *recordingStore) Take(_ context.Context, key string, _ Rule) (time.Duration, error) {
	s.keys = append(s.keys, key)
	return time.Minute, s.err
}

func TestLimiterHidesClients(t *testing.T) {
	store := &recordingStore{}
	limiter := New(store, "secret")
	ctx := context.Background()
	limiter.Take(ctx, Rule{Name: "chat"}, "203.0.113.7")
	limiter.Take(ctx, Rule{Name: "login"}, "203.0.113.7")
	New(store, "other secret").Take(ctx, Rule{Name: "chat"}, "203.0.113.7")
	limiter.Take(ctx, Rule{Name: "chat"}, "203.0.113.7")

	require.NotContains(t, store.keys[0], "203")
	require.NotEqual(t, store.keys[0], store.keys[1], "rules have separate counters")
	require.NotEqual(t, store.keys[0], store.keys[2], "a hash cannot be guessed without the secret")
	require.Equal(t, store.keys[0], store.keys[3])
}

func TestLimiterAllowsRequestsWhenTheStoreFails(t *testing.T) {
	limiter := New(&recordingStore{err: errors.New("database is down")}, "secret")
	require.Zero(t, limiter.Take(context.Background(), Rule{Name: "chat"}, "a"))
}
