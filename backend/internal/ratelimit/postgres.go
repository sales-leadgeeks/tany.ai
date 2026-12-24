package ratelimit

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/jmoiron/sqlx"
)

// Postgres shares the counters between all API instances, at the cost of one
// write per limited request.
type Postgres struct {
	db *sqlx.DB
}

// NewPostgres constructs a Store on the rate_limits table.
func NewPostgres(db *sqlx.DB) *Postgres {
	return &Postgres{db: db}
}

// Take implements Store. The upsert is atomic: parallel requests of one client
// queue up on its row.
func (p *Postgres) Take(ctx context.Context, key string, rule Rule) (time.Duration, error) {
	interval := rule.Interval.Seconds()
	var allowed bool
	err := p.db.GetContext(ctx, &allowed, `INSERT INTO rate_limits AS r (key, full_at)
VALUES ($1, NOW() + make_interval(secs => $2))
ON CONFLICT (key) DO UPDATE SET full_at = GREATEST(r.full_at, NOW()) + make_interval(secs => $2)
WHERE GREATEST(r.full_at, NOW()) + make_interval(secs => $2) <= NOW() + make_interval(secs => $3)
RETURNING TRUE`, key, interval, interval*float64(rule.Burst))
	if err == nil || !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}

	var wait float64
	err = p.db.GetContext(ctx, &wait, `SELECT GREATEST(0.001, EXTRACT(EPOCH FROM full_at - NOW()) + $2 - $3)::float8 FROM rate_limits WHERE key = $1`,
		key, interval, interval*float64(rule.Burst))
	if errors.Is(err, sql.ErrNoRows) {
		return time.Second, nil // just cleaned up; the client can try again
	}
	return time.Duration(wait * float64(time.Second)), err
}
