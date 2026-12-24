package jobs

import (
	"errors"
	"log/slog"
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
	job, err := h.manager.Get(c.Request.Context(), id)
	if errors.Is(err, ErrNotFound) {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "job not found", nil)
		return
	}
	if err != nil {
		slog.Error("job_lookup_failed", "error", err, "request_id", c.GetString("request_id"))
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
		return
	}
	httpapi.RespondData(c, http.StatusOK, job)
}

// RespondSubmitted answers a request that started a job, or explains why it
// could not be started.
func RespondSubmitted(c *gin.Context, job Job, err error) {
	switch {
	case errors.Is(err, ErrActive):
		httpapi.RespondError(c, http.StatusConflict, httpapi.ErrorCodeConflict, "another sync or reindex is already running", nil)
	case err != nil:
		slog.Error("job_submit_failed", "error", err, "request_id", c.GetString("request_id"))
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to start the job", nil)
	default:
		httpapi.RespondData(c, http.StatusAccepted, gin.H{"jobId": job.ID, "type": job.Kind, "status": job.Status})
	}
}
