package kb

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func sampleDatabase(t *testing.T) *sqlx.DB {
	t.Helper()
	db := testdb.New(t)
	db.MustExec(`INSERT INTO profile (id, name, title) VALUES (gen_random_uuid(), 'Tanya', 'Lead')`)
	db.MustExec(`INSERT INTO skills (id, name, "order") VALUES (gen_random_uuid(), 'SQL', 2), (gen_random_uuid(), 'Go', 1)`)
	db.MustExec(`INSERT INTO services (id, name, price_min, price_max, currency, "order", is_active)
		VALUES (gen_random_uuid(), 'Build', 1000, 2000, 'IDR', 1, TRUE), (gen_random_uuid(), 'Hidden', NULL, NULL, NULL, 2, FALSE)`)
	db.MustExec(`INSERT INTO projects (id, title, tech_stack, "order", is_featured) VALUES (gen_random_uuid(), 'Shop', '{Go}', 1, TRUE)`)
	return db
}

func get(t *testing.T, a *Aggregator) (KnowledgeBase, string, bool) {
	t.Helper()
	data, etag, hit, err := a.Get(testdb.Context(t))
	require.NoError(t, err)
	return data, etag, hit
}

func TestGetLoadsOnceAndRemembers(t *testing.T) {
	a := NewAggregator(sampleDatabase(t), time.Minute)
	data, etag, hit := get(t, a)
	require.False(t, hit)
	require.NotEmpty(t, etag)
	require.Equal(t, "Tanya", data.Profile.Name)
	require.Equal(t, []Skill{{Name: "Go"}, {Name: "SQL"}}, data.Skills)
	require.Len(t, data.Services, 1)
	require.Equal(t, []string{"IDR 1000", "IDR 2000"}, data.Services[0].PriceRange)
	require.Equal(t, []string{"Go"}, data.Projects[0].TechStack)

	again, sameETag, hit := get(t, a)
	require.True(t, hit)
	require.Equal(t, data, again)
	require.Equal(t, etag, sameETag)
}

func TestAChangeIsVisibleOnEveryInstanceAtOnce(t *testing.T) {
	db := sampleDatabase(t)
	a, b := NewAggregator(db, time.Hour), NewAggregator(db, time.Hour)
	_, before, _ := get(t, a)
	get(t, b)

	db.MustExec(`UPDATE services SET price_min = 1500`)
	require.NoError(t, a.Invalidate(testdb.Context(t)))
	for _, instance := range []*Aggregator{a, b} {
		data, etag, hit := get(t, instance)
		require.False(t, hit)
		require.NotEqual(t, before, etag)
		require.Equal(t, "IDR 1500", data.Services[0].PriceRange[0])
	}
}

func TestUnannouncedChangesShowUpAfterTheTTL(t *testing.T) {
	db := sampleDatabase(t)
	a := NewAggregator(db, 50*time.Millisecond)
	get(t, a)
	db.MustExec(`UPDATE profile SET name = 'Budi'`)
	require.Eventually(t, func() bool { data, _, _ := get(t, a); return data.Profile.Name == "Budi" }, 2*time.Second, 20*time.Millisecond)
}

func TestParallelRequestsShareOneLoad(t *testing.T) {
	a := NewAggregator(sampleDatabase(t), time.Minute)
	var loads atomic.Int32
	started, release := make(chan struct{}), make(chan struct{})
	a.load = func(ctx context.Context) (KnowledgeBase, error) {
		if loads.Add(1) == 1 {
			close(started)
		}
		<-release
		return a.query(ctx)
	}

	// The first one starts the load and leaves; the others still get their answer.
	impatient, leave := context.WithCancel(testdb.Context(t))
	gone := make(chan error, 1)
	go func() { _, _, _, err := a.Get(impatient); gone <- err }()
	<-started
	var waiting sync.WaitGroup
	for range 10 {
		waiting.Go(func() {
			data, _, _, err := a.Get(testdb.Context(t))
			if err != nil || data.Profile.Name != "Tanya" {
				t.Errorf("got %q, %v", data.Profile.Name, err)
			}
		})
	}
	leave()
	require.ErrorIs(t, <-gone, context.Canceled)
	close(release)
	waiting.Wait()
	require.EqualValues(t, 1, loads.Load())
}

func TestAChangeDuringALoadIsNotLost(t *testing.T) {
	db := sampleDatabase(t)
	a := NewAggregator(db, time.Hour)
	changed := false
	a.load = func(ctx context.Context) (KnowledgeBase, error) {
		data, err := a.query(ctx)
		if !changed {
			changed = true
			db.MustExec(`UPDATE profile SET name = 'Budi'`)
			require.NoError(t, a.Invalidate(ctx))
		}
		return data, err
	}
	get(t, a) // read before the change
	data, _, hit := get(t, a)
	require.False(t, hit)
	require.Equal(t, "Budi", data.Profile.Name)
}

func TestTheLastVersionSurvivesADatabaseOutage(t *testing.T) {
	db := sampleDatabase(t)
	a, empty := NewAggregator(db, time.Minute), NewAggregator(db, time.Minute)
	get(t, a)
	require.NoError(t, db.Close())
	data, _, hit := get(t, a)
	require.True(t, hit)
	require.Equal(t, "Tanya", data.Profile.Name)
	_, _, _, err := empty.Get(testdb.Context(t))
	require.Error(t, err)
}
