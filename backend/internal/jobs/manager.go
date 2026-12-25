// Package jobs runs long operations outside of HTTP requests. A PostgreSQL
// advisory lock makes sure that a job runs on one API instance at a time, and
// the jobs table keeps the outcome. See docs/ADR/014-coordinated-background-jobs.md.
package jobs

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"log/slog"
	"runtime/debug"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"github.com/tanydotai/tanyai/backend/internal/metrics"
	"github.com/tanydotai/tanyai/backend/internal/requestid"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
	"github.com/tanydotai/tanyai/backend/internal/tracing"
)

// Status describes the lifecycle state of a background job.
type Status string

const (
	StatusRunning   Status = "running"
	StatusSucceeded Status = "succeeded"
	StatusFailed    Status = "failed"
)

// Kind identifies the operation being run.
type Kind string

const (
	KindExternalSync Kind = "external_sync"
	KindReindex      Kind = "reindex"
	KindRetention    Kind = "retention"
)

// lockClass sets these advisory locks apart from any other in the database.
const lockClass = 0x74616e79 // "tany"

// lock returns the lock of a kind. Sync and reindex share one, because a
// reindex reads what a sync writes.
func (k Kind) lock() int32 {
	if k == KindRetention {
		return 2
	}
	return 1
}

// lockKey keeps the jobs of tenants from waiting for each other. The default
// tenant uses the plain lock, as every version before tenants did. Two tenants can
// end up with the same key; then one of them has to try again.
func lockKey(owner uuid.UUID, kind Kind) int32 {
	if owner == tenant.Default {
		return kind.lock()
	}
	hash := fnv.New32a()
	_, _ = hash.Write(owner[:])
	return int32(hash.Sum32()&^3) | kind.lock()
}

// lockMates returns the kinds that share the lock of a kind.
func (k Kind) lockMates() []string {
	var mates []string
	for _, kind := range []Kind{KindExternalSync, KindReindex, KindRetention} {
		if kind.lock() == k.lock() {
			mates = append(mates, string(kind))
		}
	}
	return mates
}

const (
	// maxDuration ends a job that got stuck, which would block all later ones.
	maxDuration = 30 * time.Minute
	// lockCheckInterval bounds how long a job continues after losing its lock.
	lockCheckInterval = 10 * time.Second
	recordTimeout     = 5 * time.Second

	interrupted = "interrupted by a restart; start it again"
)

var (
	// ErrActive indicates that a job of the same group is already running, here
	// or on another instance.
	ErrActive = errors.New("another background job is already running")
	// ErrNotFound indicates an unknown job ID.
	ErrNotFound = errors.New("job not found")
	errClosed   = errors.New("the server is shutting down")
	errLockLost = errors.New("lost the database connection that holds the job lock")
)

// Job is the public status representation returned by the admin API.
type Job struct {
	ID         uuid.UUID        `json:"id" db:"id"`
	Kind       Kind             `json:"type" db:"kind"`
	Status     Status           `json:"status" db:"status"`
	CreatedAt  time.Time        `json:"createdAt" db:"created_at"`
	FinishedAt *time.Time       `json:"finishedAt,omitempty" db:"finished_at"`
	Result     *json.RawMessage `json:"result,omitempty" db:"result"`
	Error      *string          `json:"error,omitempty" db:"error"`
}

// Work is the operation to run. It must be safe to repeat, because a job that
// was interrupted is started again from the beginning.
type Work func(context.Context) (any, error)

// Manager runs jobs.
type Manager struct {
	db *sqlx.DB

	// ctx ends when running jobs have to stop.
	ctx    context.Context
	cancel context.CancelCauseFunc

	mu      sync.Mutex
	closed  bool
	running sync.WaitGroup
	// slots limits the jobs of this instance. Each one holds a database connection
	// for its lock, and requests need some too.
	slots chan struct{}
}

// maxJobs is how many jobs of all tenants one instance runs at once.
const maxJobs = 3

// NewManager creates a job manager with a lifecycle independent of any one
// HTTP request. Close it when the server shuts down.
func NewManager(db *sqlx.DB) *Manager {
	ctx, cancel := context.WithCancelCause(context.Background())
	return &Manager{db: db, ctx: ctx, cancel: cancel, slots: make(chan struct{}, maxJobs)}
}

// Submit starts a job of the context's tenant in the background and returns its
// initial state.
func (m *Manager) Submit(ctx context.Context, kind Kind, work Work) (Job, error) {
	job, run, err := m.begin(ctx, kind, work, 0)
	if err != nil {
		return Job{}, err
	}
	go run()
	return job, nil
}

// Run runs a job and waits for it. It is meant for command-line tools, and stops
// when ctx ends.
func (m *Manager) Run(ctx context.Context, kind Kind, work Work) (Job, error) {
	job, run, err := m.begin(ctx, kind, work, 0)
	if err != nil {
		return Job{}, err
	}
	stop := context.AfterFunc(ctx, func() { m.cancel(context.Cause(ctx)) })
	defer stop()
	run()
	return m.Get(context.WithoutCancel(ctx), job.ID)
}

// Every runs a job now and then once per interval, across all instances: it is
// skipped when another instance completed it recently. It returns immediately
// and continues until ctx ends.
func (m *Manager) Every(ctx context.Context, interval time.Duration, kind Kind, work Work) {
	attempt := func() {
		_, run, err := m.begin(ctx, kind, work, interval)
		switch {
		case err == nil:
			run()
		case errors.Is(err, ErrActive), errors.Is(err, errRecent), errors.Is(err, errClosed), ctx.Err() != nil:
		default:
			slog.ErrorContext(ctx, "scheduled_job_failed_to_start", "kind", kind, "error", err)
		}
	}
	go func() {
		// Checking more often than the interval lets another instance take over
		// soon after the one that did the last run has gone.
		ticker := time.NewTicker(max(interval/24, time.Second))
		defer ticker.Stop()
		for {
			attempt()
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}

var errRecent = errors.New("the job already ran recently")

// begin takes the lock and records the job. The caller must call run, which
// releases the lock at the end. With notWithin set, nothing happens when the
// last successful run is more recent than that.
func (m *Manager) begin(ctx context.Context, kind Kind, work Work, notWithin time.Duration) (_ Job, run func(), err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return Job{}, nil, errClosed
	}

	select {
	case m.slots <- struct{}{}:
	default:
		return Job{}, nil, ErrActive
	}
	conn, err := m.lock(ctx, kind)
	if err != nil {
		<-m.slots
		return Job{}, nil, err
	}
	defer func() {
		if err != nil {
			m.unlock(conn, tenant.ID(ctx), kind)
			<-m.slots
		}
	}()

	if notWithin > 0 {
		var recent bool
		// A little tolerance keeps the time of day from drifting.
		if err := m.db.GetContext(ctx, &recent, `SELECT EXISTS (SELECT 1 FROM jobs WHERE kind = $1 AND status = 'succeeded'
			AND finished_at > NOW() - make_interval(secs => $2) AND tenant_id = $3)`, kind, (notWithin * 95 / 100).Seconds(), tenant.ID(ctx)); err != nil {
			return Job{}, nil, err
		}
		if recent {
			return Job{}, nil, errRecent
		}
	}
	// Whoever holds the lock is the only one running, so other unfinished jobs
	// under the same lock were cut off.
	if _, err := m.db.ExecContext(ctx, `UPDATE jobs SET status = 'failed', error = $2, finished_at = NOW() WHERE status = 'running' AND kind = ANY($1) AND tenant_id = $3`,
		pq.Array(kind.lockMates()), interrupted, tenant.ID(ctx)); err != nil {
		return Job{}, nil, err
	}
	job := Job{ID: uuid.New(), Kind: kind, Status: StatusRunning, CreatedAt: time.Now().UTC()}
	if _, err := m.db.ExecContext(ctx, `INSERT INTO jobs (tenant_id, id, kind, status, created_at) VALUES ($1, $2, $3, $4, $5)`, tenant.ID(ctx), job.ID, job.Kind, job.Status, job.CreatedAt); err != nil {
		return Job{}, nil, err
	}

	m.running.Add(1)
	return job, func() {
		defer m.running.Done()
		defer func() { <-m.slots }()
		defer m.unlock(conn, tenant.ID(ctx), kind)
		detached := tenant.With(requestid.WithContext(m.ctx, requestid.FromContext(ctx)), tenant.ID(ctx))
		m.execute(detached, conn, job, work)
	}, nil
}

func (m *Manager) execute(ctx context.Context, conn *sqlx.Conn, job Job, work Work) {
	ctx, cancel := context.WithTimeoutCause(ctx, maxDuration, fmt.Errorf("stopped after %s", maxDuration))
	defer cancel()
	ctx, stop := context.WithCancelCause(ctx)
	defer stop(nil)
	go watchLock(ctx, conn, stop)

	ctx, end := tracing.Start(ctx, "job "+string(job.Kind))
	result, err := guard(ctx, work)
	end(err)
	if err != nil && ctx.Err() != nil {
		err = fmt.Errorf("%w (%w)", context.Cause(ctx), err)
	}
	m.record(context.WithoutCancel(ctx), job, result, err)
}

// guard turns a panic into an error, so a bug in one job does not end the API.
func guard(ctx context.Context, work Work) (result any, err error) {
	defer func() {
		if cause := recover(); cause != nil {
			slog.ErrorContext(ctx, "job_panicked", "panic", fmt.Sprint(cause), "stack", string(debug.Stack()))
			err = errors.New("internal error")
		}
	}()
	return work(ctx)
}

func (m *Manager) record(ctx context.Context, job Job, result any, err error) {
	log := slog.With("job_id", job.ID.String(), "kind", job.Kind, "duration_ms", time.Since(job.CreatedAt).Milliseconds())
	status, message := StatusSucceeded, sql.NullString{}
	var encoded []byte
	if err == nil && result != nil {
		encoded, err = json.Marshal(result)
	}
	if err != nil {
		status, message = StatusFailed, sql.NullString{String: err.Error(), Valid: true}
		log.ErrorContext(ctx, "job_failed", "error", err)
	} else {
		log.InfoContext(ctx, "job_succeeded")
	}
	metrics.Job(string(job.Kind), string(status), status == StatusSucceeded, time.Since(job.CreatedAt))

	ctx, cancel := context.WithTimeout(ctx, recordTimeout)
	defer cancel()
	if _, err := m.db.ExecContext(ctx, `UPDATE jobs SET status = $2, result = $3, error = $4, finished_at = NOW() WHERE id = $1 AND tenant_id = $5`,
		job.ID, status, encoded, message, tenant.ID(ctx)); err != nil {
		log.ErrorContext(ctx, "job_record_failed", "error", err)
	}
}

// Get returns the current state of a job, wherever it runs.
func (m *Manager) Get(ctx context.Context, id uuid.UUID) (Job, error) {
	// A job finishes before its lock is released. If the lock is free and the job
	// still says "running", its instance is gone.
	const find = `SELECT id, kind, status, created_at, finished_at, result, error FROM jobs WHERE id = $1 AND tenant_id = $2`
	var job Job
	if err := m.db.GetContext(ctx, &job, find, id, tenant.ID(ctx)); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Job{}, ErrNotFound
		}
		return Job{}, err
	}
	if job.Status != StatusRunning {
		return job, nil
	}
	if _, err := m.db.ExecContext(ctx, `UPDATE jobs SET status = 'failed', error = $4, finished_at = NOW()
		WHERE id = $1 AND tenant_id = $5 AND status = 'running' AND NOT EXISTS (
			SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted AND classid = $2 AND objid = $3
			AND database = (SELECT oid FROM pg_database WHERE datname = current_database()))`,
		id, lockClass, uint32(lockKey(tenant.ID(ctx), job.Kind)), interrupted, tenant.ID(ctx)); err != nil {
		return Job{}, err
	}
	err := m.db.GetContext(ctx, &job, find, id, tenant.ID(ctx))
	return job, err
}

// Close stops accepting jobs and waits for running ones. When ctx ends first
// they are cancelled.
func (m *Manager) Close(ctx context.Context) {
	m.mu.Lock()
	m.closed = true
	m.mu.Unlock()

	done := make(chan struct{})
	go func() {
		m.running.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-ctx.Done():
		m.cancel(errClosed)
		// Long enough to record the outcome.
		select {
		case <-done:
		case <-time.After(recordTimeout):
		}
	}
	m.cancel(errClosed)
}

// lock takes the advisory lock on a connection of its own. PostgreSQL releases
// the lock when that connection ends, also when the process crashes.
func (m *Manager) lock(ctx context.Context, kind Kind) (*sqlx.Conn, error) {
	conn, err := m.db.Connx(ctx)
	if err != nil {
		return nil, err
	}
	var acquired bool
	// The keepalives let the server notice a vanished machine within a minute.
	if _, err = conn.ExecContext(ctx, `SELECT set_config('tcp_keepalives_idle', '30', false),
		set_config('tcp_keepalives_interval', '10', false), set_config('tcp_keepalives_count', '3', false)`); err == nil {
		err = conn.GetContext(ctx, &acquired, `SELECT pg_try_advisory_lock($1, $2)`, lockClass, lockKey(tenant.ID(ctx), kind))
	}
	if err != nil {
		discard(conn) // it may hold the lock
		return nil, err
	}
	if !acquired {
		_ = conn.Close()
		return nil, ErrActive
	}
	return conn, nil
}

func (m *Manager) unlock(conn *sqlx.Conn, owner uuid.UUID, kind Kind) {
	ctx, cancel := context.WithTimeout(context.Background(), recordTimeout)
	defer cancel()
	var released bool
	if err := conn.GetContext(ctx, &released, `SELECT pg_advisory_unlock($1, $2)`, lockClass, lockKey(owner, kind)); err != nil || !released {
		discard(conn)
		return
	}
	_ = conn.Close()
}

// discard closes the connection for real instead of returning it to the pool.
func discard(conn *sqlx.Conn) {
	_ = conn.Raw(func(any) error { return driver.ErrBadConn })
	_ = conn.Close()
}

// watchLock stops a job whose lock is gone, before another instance has done
// much of the same work.
func watchLock(ctx context.Context, conn *sqlx.Conn, stop context.CancelCauseFunc) {
	ticker := time.NewTicker(lockCheckInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := conn.PingContext(ctx); err != nil && ctx.Err() == nil {
				stop(errLockLost)
				return
			}
		}
	}
}
