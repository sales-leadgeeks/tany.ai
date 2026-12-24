package jobs

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
)

// Handler exposes job status to authenticated admin callers.
type Handler struct {
	manager *Manager
}

// NewHandler constructs a job status handler.
func NewHandler(manager *Manager) *Handler {
	return &Handler{manager: manager}
}

// Get returns the status of a submitted job.
func (h *Handler) Get(c *gin.Context) {
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}
	if h == nil || h.manager == nil {
		httpapi.RespondError(c, http.StatusServiceUnavailable, httpapi.ErrorCodeInternal, "job manager unavailable", nil)
		return
	}
	job, ok := h.manager.Get(id)
	if !ok {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "job not found", nil)
		return
	}
	httpapi.RespondData(c, http.StatusOK, job)
}
