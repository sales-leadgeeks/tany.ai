// Package ratelimit limits how often a client may do something. The state is one
// timestamp per client (the GCRA algorithm), so it fits in memory as well as in
// a database row that several API instances share.
package ratelimit

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"log/slog"
	"time"
)

// Rule allows Burst requests at once and one more every Interval.
type Rule struct {
	// Name separates the counters of different rules.
	Name     string
	Interval time.Duration
	Burst    int
}

// Per builds a rule from a number of requests in a period.
func Per(name string, requests int, period time.Duration, burst int) Rule {
	return Rule{Name: name, Interval: period / time.Duration(requests), Burst: burst}
}

// Store keeps the counters.
type Store interface {
	// Take uses up one request. It returns 0 when the request is allowed, and
	// otherwise how long to wait before the next one can be.
	Take(ctx context.Context, key string, rule Rule) (time.Duration, error)
}

// Limiter applies rules to clients.
type Limiter struct {
	store  Store
	secret []byte
}

// New constructs a Limiter. Clients are stored under a keyed hash, so whoever
// reads the counters cannot tell which address or account they belong to.
func New(store Store, secret string) *Limiter {
	return &Limiter{store: store, secret: []byte("ratelimit:" + secret)}
}

// Take uses up one request of a client. It returns 0 when the request is
// allowed, and otherwise how long to wait. When the store fails the request is
// allowed: an outage of the limiter must not take the API down with it.
func (l *Limiter) Take(ctx context.Context, rule Rule, client string) time.Duration {
	mac := hmac.New(sha256.New, l.secret)
	mac.Write([]byte(rule.Name + "\x00" + client))
	key := base64.RawURLEncoding.EncodeToString(mac.Sum(nil)[:18])

	wait, err := l.store.Take(ctx, key, rule)
	if err != nil {
		if ctx.Err() == nil {
			slog.ErrorContext(ctx, "rate_limit_failed", "rule", rule.Name, "error", err)
		}
		return 0
	}
	return wait
}
