package ratelimit

import (
	"context"
	"sync"
	"time"
)

// sweepInterval is how often forgotten clients are removed.
const sweepInterval = time.Minute

// Memory keeps the counters in this process. With several API instances each
// one counts on its own, so the effective limit is multiplied; use Postgres then.
type Memory struct {
	mu sync.Mutex
	// full maps a client to the moment its allowance is complete again.
	full      map[string]time.Time
	nextSweep time.Time
	now       func() time.Time
}

// NewMemory constructs an in-process Store.
func NewMemory() *Memory {
	return &Memory{full: make(map[string]time.Time), now: time.Now}
}

// Take implements Store.
func (m *Memory) Take(_ context.Context, key string, rule Rule) (time.Duration, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	if now.After(m.nextSweep) {
		for client, full := range m.full {
			if full.Before(now) {
				delete(m.full, client)
			}
		}
		m.nextSweep = now.Add(sweepInterval)
	}

	full := m.full[key]
	if full.Before(now) {
		full = now
	}
	full = full.Add(rule.Interval)
	if wait := full.Sub(now) - time.Duration(rule.Burst)*rule.Interval; wait > 0 {
		return wait, nil
	}
	m.full[key] = full
	return 0, nil
}
