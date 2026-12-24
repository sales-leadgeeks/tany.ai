// Package retention deletes personal and operational data once it is older than
// its configured retention period. docs/DATA-PRIVACY.md documents the policy.
package retention

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jmoiron/sqlx"
)

// Policy holds retention periods in days. Zero keeps the data forever.
type Policy struct {
	ChatDays      int
	LeadDays      int
	AnalyticsDays int
}

type rule struct {
	name string
	days int
	// Each statement takes the cutoff timestamp as $1.
	statements []string
}

// Service applies a Policy to the database.
type Service struct {
	db    *sqlx.DB
	rules []rule
	now   func() time.Time
}

// New constructs a retention service.
func New(db *sqlx.DB, policy Policy) *Service {
	return &Service{db: db, now: time.Now, rules: []rule{
		{"chat", policy.ChatDays, []string{
			// Sessions cascade to their messages. updated_at moves on every
			// message, so an ongoing conversation is kept whole.
			`DELETE FROM chat_sessions WHERE updated_at < $1`,
			// Messages written before sessions existed have no parent row.
			`DELETE FROM chat_history h WHERE h.created_at < $1
			   AND NOT EXISTS (SELECT 1 FROM chat_sessions s WHERE s.id = h.chat_id)`,
		}},
		{"leads", policy.LeadDays, []string{`DELETE FROM leads WHERE created_at < $1`}},
		{"analytics", policy.AnalyticsDays, []string{
			`DELETE FROM analytics_events WHERE timestamp < $1`,
			`DELETE FROM analytics_summary WHERE date < $1::date`,
		}},
	}}
}

// Run applies every rule once and returns the deleted row count per rule. A
// failing rule does not stop the others.
func (s *Service) Run(ctx context.Context) (map[string]int64, error) {
	deleted := make(map[string]int64, len(s.rules)+2)
	var errs []error
	for _, r := range s.rules {
		if r.days <= 0 {
			continue
		}
		cutoff := s.now().UTC().AddDate(0, 0, -r.days)
		for _, statement := range r.statements {
			count, err := s.exec(ctx, statement, cutoff)
			deleted[r.name] += count
			if err != nil {
				errs = append(errs, fmt.Errorf("retention %s: %w", r.name, err))
				break
			}
		}
	}
	for _, table := range []struct {
		name, statement string
		cutoff          time.Time
	}{
		// Expired refresh tokens can never be used again.
		{"refresh_tokens", `DELETE FROM refresh_tokens WHERE expires_at < $1`, s.now().UTC()},
		// The throttle forgets attempts after an hour by itself.
		{"rate_limits", `DELETE FROM rate_limits WHERE full_at < $1`, s.now().UTC()},
		{"login_throttle", `DELETE FROM login_throttle WHERE last_attempt_at < $1`, s.now().UTC().Add(-24 * time.Hour)},
	} {
		count, err := s.exec(ctx, table.statement, table.cutoff)
		deleted[table.name] = count
		if err != nil {
			errs = append(errs, fmt.Errorf("retention %s: %w", table.name, err))
		}
	}
	return deleted, errors.Join(errs...)
}

func (s *Service) exec(ctx context.Context, statement string, cutoff time.Time) (int64, error) {
	result, err := s.db.ExecContext(ctx, statement, cutoff)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

// Start runs the policy immediately and then once per interval until ctx ends.
func (s *Service) Start(ctx context.Context, interval time.Duration) {
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			deleted, err := s.Run(ctx)
			switch {
			case ctx.Err() != nil:
				return
			case err != nil:
				slog.Error("retention_failed", "error", err)
			default:
				slog.Info("retention_completed", "deleted", deleted)
			}
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}
