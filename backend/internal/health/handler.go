package health

import (
	"context"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	databasePingTimeout = 2 * time.Second
	// databaseTTL keeps a flood of probes away from the connection pool.
	databaseTTL = time.Second
)

type databasePinger interface {
	PingContext(context.Context) error
}

// Handler serves the liveness, readiness and aggregate probes.
type Handler struct {
	db       databasePinger
	monitor  *Monitor
	draining atomic.Bool

	mu        sync.Mutex
	checkedAt time.Time
	reachable bool
}

// NewHandler returns a Handler. The monitor reports the dependencies that the
// API can do without for a while.
func NewHandler(db databasePinger, monitor *Monitor) *Handler {
	return &Handler{db: db, monitor: monitor}
}

// Drain makes the readiness probe fail, so a load balancer sends new requests
// elsewhere while this instance finishes the ones it has.
func (h *Handler) Drain() { h.draining.Store(true) }

// Live reports whether the process is running. It does not check anything else:
// restarting this process would not repair a database.
func (h *Handler) Live(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": OK})
}

// Ready reports whether this instance should receive requests. Only the database
// decides. Without storage or an AI provider the API still answers, and every
// other instance would have the same problem, so those are reported as degraded.
func (h *Handler) Ready(c *gin.Context) {
	if h.draining.Load() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "stopping"})
		return
	}
	if !h.databaseReachable(c.Request.Context()) {
		respondDatabaseFailure(c)
		return
	}

	overall := "ok"
	response := gin.H{"database": gin.H{"status": OK}}
	for name, status := range h.monitor.Status() {
		response[name] = gin.H{"status": status}
		if status == Failing {
			overall = "degraded"
		}
	}
	response["status"] = overall
	c.JSON(http.StatusOK, response)
}

// Healthy answers the older combined probe: the API and its database.
func (h *Handler) Healthy(c *gin.Context) {
	if !h.databaseReachable(c.Request.Context()) {
		respondDatabaseFailure(c)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": OK, "database": gin.H{"status": OK}})
}

// respondDatabaseFailure leaves out the reason, which can name internal hosts.
func respondDatabaseFailure(c *gin.Context) {
	c.JSON(http.StatusServiceUnavailable, gin.H{"status": Failing, "database": gin.H{"status": Failing}})
}

func (h *Handler) databaseReachable(request context.Context) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.checkedAt.IsZero() && time.Since(h.checkedAt) < databaseTTL {
		return h.reachable
	}
	// The result is shared, so one impatient caller must not spoil it.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(request), databasePingTimeout)
	defer cancel()
	h.reachable = h.db.PingContext(ctx) == nil
	h.checkedAt = time.Now()
	return h.reachable
}
