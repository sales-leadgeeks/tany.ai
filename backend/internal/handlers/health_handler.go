package handlers

import (
	"context"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
)

const databasePingTimeout = 2 * time.Second

type databasePinger interface {
	PingContext(context.Context) error
}

// HealthHandler serves liveness, readiness, and aggregate health probes.
type HealthHandler struct {
	db       databasePinger
	draining atomic.Bool
}

// NewHealthHandler returns a new HealthHandler instance.
func NewHealthHandler(db databasePinger) *HealthHandler {
	return &HealthHandler{db: db}
}

// Drain makes the readiness probe fail, so a load balancer sends new requests
// elsewhere while this instance finishes the ones it has.
func (h *HealthHandler) Drain() { h.draining.Store(true) }

// HandleLiveness reports whether the process is running. It intentionally does
// not check any external dependency so it can be used to restart a stuck pod.
func (h *HealthHandler) HandleLiveness(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// HandleReadiness reports whether the API can reach its database dependency.
func (h *HealthHandler) HandleReadiness(c *gin.Context) {
	if h.draining.Load() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "stopping"})
		return
	}
	if !h.databaseIsReady(c.Request.Context()) {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"status": "error",
			"database": gin.H{
				"status": "error",
			},
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status": "ok",
		"database": gin.H{
			"status": "ok",
		},
	})
}

// HandleHealth writes a backwards-compatible aggregate payload for the API and
// database status. Database failures deliberately omit the raw driver error.
func (h *HealthHandler) HandleHealth(c *gin.Context) {
	response := gin.H{
		"status": "ok",
	}

	// Keep the historical behavior for a server constructed without a database:
	// /healthz remains a lightweight aggregate heartbeat in that case. Readiness
	// still treats a missing database as unavailable.
	if h == nil || h.db == nil {
		c.JSON(http.StatusOK, response)
		return
	}

	if !h.databaseIsReady(c.Request.Context()) {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"status": "error",
			"database": gin.H{
				"status": "error",
			},
		})
		return
	}

	if h.db != nil {
		response["database"] = gin.H{"status": "ok"}
	}

	c.JSON(http.StatusOK, response)
}

func (h *HealthHandler) databaseIsReady(requestContext context.Context) bool {
	if h == nil || h.db == nil {
		return false
	}

	ctx, cancel := context.WithTimeout(requestContext, databasePingTimeout)
	defer cancel()

	return h.db.PingContext(ctx) == nil
}
