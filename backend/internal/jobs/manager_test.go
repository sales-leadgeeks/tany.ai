package jobs

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/requestid"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// instance is one API server; several of them share a database.
func instance(t *testing.T, db *sqlx.DB) *Manager {
	manager := NewManager(db)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		manager.Close(ctx)
	})
	return manager
}

// blocking is work that runs until release is closed.
func blocking() (work Work, started, release chan struct{}) {
	started, release = make(chan struct{}), make(chan struct{})
	return func(ctx context.Context) (any, error) {
		close(started)
		select {
		case <-release:
			return map[string]int{"indexed": 2}, nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}, started, release
}

func noop(context.Context) (any, error) { return nil, nil }

func finished(t *testing.T, manager *Manager, id uuid.UUID) Job {
	t.Helper()
	var job Job
	require.Eventually(t, func() bool {
		var err error
		job, err = manager.Get(context.Background(), id)
		return err == nil && job.Status != StatusRunning
	}, 5*time.Second, 10*time.Millisecond)
	return job
}

func TestOneJobAtATimeAcrossInstances(t *testing.T) {
	ctx, db := context.Background(), testdb.New(t)
	a, b := instance(t, db), instance(t, db)
	work, started, release := blocking()

	job, err := a.Submit(ctx, KindReindex, work)
	require.NoError(t, err)
	<-started
	for _, manager := range []*Manager{a, b} {
		_, err = manager.Submit(ctx, KindExternalSync, noop)
		require.ErrorIs(t, err, ErrActive)
		running, err := manager.Get(ctx, job.ID)
		require.NoError(t, err)
		require.Equal(t, StatusRunning, running.Status, "every instance can report the job")
	}
	retention, err := b.Submit(ctx, KindRetention, noop)
	require.NoError(t, err, "retention does not wait for the others")
	finished(t, b, retention.ID)

	close(release)
	done := finished(t, b, job.ID)
	require.Equal(t, StatusSucceeded, done.Status)
	require.JSONEq(t, `{"indexed":2}`, string(*done.Result))
	require.Eventually(t, func() bool {
		_, err := b.Submit(ctx, KindExternalSync, noop)
		return err == nil
	}, time.Second, 10*time.Millisecond, "the lock is free again")
}

func TestFailuresAndPanicsAreRecorded(t *testing.T) {
	ctx := context.Background()
	manager := instance(t, testdb.New(t))
	for want, work := range map[string]Work{
		"provider unavailable": func(context.Context) (any, error) { return nil, errors.New("provider unavailable") },
		"internal error":       func(context.Context) (any, error) { panic("bug") },
	} {
		var job Job
		require.Eventually(t, func() (ok bool) {
			var err error
			job, err = manager.Submit(ctx, KindReindex, work)
			return err == nil
		}, time.Second, 10*time.Millisecond)
		failed := finished(t, manager, job.ID)
		require.Equal(t, StatusFailed, failed.Status)
		require.Equal(t, want, *failed.Error)
		require.NotNil(t, failed.FinishedAt)
	}
}

func TestAJobOfACrashedInstanceIsReportedAsInterrupted(t *testing.T) {
	ctx, db := context.Background(), testdb.New(t)
	survivor := instance(t, db)
	// A crash leaves the row but not the lock.
	left := func(kind Kind) uuid.UUID {
		id := uuid.New()
		db.MustExec(`INSERT INTO jobs (id, kind, status) VALUES ($1, $2, 'running')`, id, kind)
		return id
	}

	seen := left(KindReindex)
	job, err := survivor.Get(ctx, seen)
	require.NoError(t, err)
	require.Equal(t, StatusFailed, job.Status)
	require.Contains(t, *job.Error, "interrupted")

	unseen := left(KindReindex)
	work, started, release := blocking()
	_, err = survivor.Submit(ctx, KindExternalSync, work)
	require.NoError(t, err)
	<-started
	job, err = survivor.Get(ctx, unseen)
	require.NoError(t, err)
	require.Equal(t, StatusFailed, job.Status, "also while another job holds the lock")
	close(release)

	_, err = survivor.Get(ctx, uuid.New())
	require.ErrorIs(t, err, ErrNotFound)
}

func TestEveryRunsOncePerIntervalAcrossInstances(t *testing.T) {
	db := testdb.New(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var runs atomic.Int32
	work := func(context.Context) (any, error) { runs.Add(1); return nil, nil }

	for range 3 {
		instance(t, db).Every(ctx, 24*time.Hour, KindRetention, work)
	}
	require.Eventually(t, func() bool { return runs.Load() == 1 }, 5*time.Second, 10*time.Millisecond)

	// A new instance the same day has nothing to do; the next day it does.
	instance(t, db).Every(ctx, 24*time.Hour, KindRetention, work)
	time.Sleep(200 * time.Millisecond)
	require.EqualValues(t, 1, runs.Load())
	require.Eventually(t, func() bool {
		result, err := db.Exec(`UPDATE jobs SET finished_at = finished_at - INTERVAL '1 day' WHERE status = 'succeeded'`)
		require.NoError(t, err)
		count, _ := result.RowsAffected()
		return count == 1
	}, time.Second, 10*time.Millisecond)
	instance(t, db).Every(ctx, 24*time.Hour, KindRetention, work)
	require.Eventually(t, func() bool { return runs.Load() == 2 }, 5*time.Second, 10*time.Millisecond)
}

func TestRunWaitsForTheResult(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	manager := instance(t, testdb.New(t))
	job, err := manager.Run(ctx, KindExternalSync, func(context.Context) (any, error) { return []string{"a"}, nil })
	require.NoError(t, err)
	require.Equal(t, StatusSucceeded, job.Status)
	require.JSONEq(t, `["a"]`, string(*job.Result))

	job, err = manager.Run(ctx, KindExternalSync, func(ctx context.Context) (any, error) {
		cancel()
		<-ctx.Done()
		return nil, ctx.Err()
	})
	require.NoError(t, err)
	require.Equal(t, StatusFailed, job.Status)
}

func TestCloseWaitsThenCancels(t *testing.T) {
	db := testdb.New(t)

	patient := NewManager(db)
	work, started, release := blocking()
	job, err := patient.Submit(context.Background(), KindReindex, work)
	require.NoError(t, err)
	<-started
	time.AfterFunc(100*time.Millisecond, func() { close(release) })
	patient.Close(context.Background())
	done, err := patient.Get(context.Background(), job.ID)
	require.NoError(t, err)
	require.Equal(t, StatusSucceeded, done.Status)
	_, err = patient.Submit(context.Background(), KindReindex, noop)
	require.ErrorIs(t, err, errClosed)

	impatient := NewManager(db)
	work, started, _ = blocking()
	job, err = impatient.Submit(context.Background(), KindReindex, work)
	require.NoError(t, err)
	<-started
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	impatient.Close(ctx)
	done, err = impatient.Get(context.Background(), job.ID)
	require.NoError(t, err)
	require.Equal(t, StatusFailed, done.Status)
	require.Contains(t, *done.Error, "shutting down")
}

func TestHandlerReturnsJobStatus(t *testing.T) {
	gin.SetMode(gin.TestMode)
	manager := instance(t, testdb.New(t))
	router := gin.New()
	router.GET("/jobs/:id", NewHandler(manager).Get)
	get := func(id string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/jobs/"+id, nil))
		return recorder
	}

	job, err := manager.Submit(context.Background(), KindReindex, noop)
	require.NoError(t, err)
	found := get(job.ID.String())
	require.Equal(t, http.StatusOK, found.Code)
	require.Contains(t, found.Body.String(), job.ID.String())
	require.Equal(t, http.StatusNotFound, get(uuid.NewString()).Code)
	require.Equal(t, http.StatusBadRequest, get("x").Code)
}

func TestAJobKeepsTheIDOfTheRequestThatStartedIt(t *testing.T) {
	manager := instance(t, testdb.New(t))
	ctx, cancel := context.WithCancel(requestid.WithContext(t.Context(), "req-9"))
	seen := make(chan string, 1)
	job, err := manager.Submit(ctx, KindReindex, func(ctx context.Context) (any, error) {
		seen <- requestid.FromContext(ctx)
		return nil, ctx.Err()
	})
	require.NoError(t, err)
	cancel() // the request ends long before the job
	require.Equal(t, "req-9", <-seen)
	require.Equal(t, StatusSucceeded, finished(t, manager, job.ID).Status)
}
