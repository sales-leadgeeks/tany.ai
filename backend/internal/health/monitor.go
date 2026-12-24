// Package health tells load balancers and people whether the API works.
package health

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/metrics"
)

// Status of something the API depends on.
type Status string

const (
	OK      Status = "ok"
	Failing Status = "error"
	// Unknown means not checked yet, or that there is no way to check.
	Unknown Status = "unknown"
)

// ErrUnknown is returned by a check that cannot tell.
var ErrUnknown = errors.New("cannot be checked")

const (
	checkInterval = 5 * time.Minute
	// A failure is checked again soon, so that a recovery shows quickly.
	recheckInterval = 30 * time.Second
	checkTimeout    = 10 * time.Second
)

// Check asks a dependency whether it works.
type Check struct {
	Name string
	Run  func(context.Context) error
}

// Monitor checks external services in the background. Probes read the last
// result, so they stay fast and cost nothing however often they come.
type Monitor struct {
	checks []Check

	mu     sync.Mutex
	status map[string]Status
}

// NewMonitor returns a monitor for the given dependencies.
func NewMonitor(checks ...Check) *Monitor {
	m := &Monitor{checks: checks, status: make(map[string]Status, len(checks))}
	for _, check := range checks {
		m.status[check.Name] = Unknown
	}
	return m
}

// Run checks each dependency now and then again and again, until ctx ends.
func (m *Monitor) Run(ctx context.Context) {
	var running sync.WaitGroup
	for _, check := range m.checks {
		running.Go(func() {
			for {
				wait := checkInterval
				if m.check(ctx, check) == Failing {
					wait = recheckInterval
				}
				select {
				case <-ctx.Done():
					return
				case <-time.After(wait):
				}
			}
		})
	}
	running.Wait()
}

func (m *Monitor) check(ctx context.Context, check Check) Status {
	limited, cancel := context.WithTimeout(ctx, checkTimeout)
	defer cancel()
	err := check.Run(limited)
	if ctx.Err() != nil {
		return Unknown // stopped, which says nothing about the dependency
	}
	status := OK
	switch {
	case errors.Is(err, ErrUnknown):
		status = Unknown
	case err != nil:
		status = Failing
	}

	m.mu.Lock()
	previous := m.status[check.Name]
	m.status[check.Name] = status
	m.mu.Unlock()
	metrics.Dependency(check.Name, status == OK)
	switch {
	case status == Failing && previous != Failing:
		slog.WarnContext(ctx, "dependency_failing", "dependency", check.Name, "error", err)
	case status == OK && previous == Failing:
		slog.InfoContext(ctx, "dependency_recovered", "dependency", check.Name)
	}
	return status
}

// Status returns the last result of every check.
func (m *Monitor) Status() map[string]Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	copied := make(map[string]Status, len(m.status))
	for name, status := range m.status {
		copied[name] = status
	}
	return copied
}
