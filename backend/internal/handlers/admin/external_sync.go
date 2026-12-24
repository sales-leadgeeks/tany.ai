package admin

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/externalsync"
)

// SourceSyncer updates the content of one external source.
type SourceSyncer interface {
	Sync(ctx context.Context, source models.ExternalSource) (externalsync.Outcome, error)
}

// JobSubmitter starts background jobs.
type JobSubmitter interface {
	Submit(ctx context.Context, kind jobs.Kind, work jobs.Work) (jobs.Job, error)
}

// ExternalSourceHandler manages admin endpoints for external sources.
type ExternalSourceHandler struct {
	sources repos.ExternalSourceRepository
	syncer  SourceSyncer
	jobs    JobSubmitter
}

// NewExternalSourceHandler constructs a handler.
func NewExternalSourceHandler(sources repos.ExternalSourceRepository, syncer SourceSyncer, submitter JobSubmitter) *ExternalSourceHandler {
	return &ExternalSourceHandler{sources: sources, syncer: syncer, jobs: submitter}
}

// List returns configured external sources.
func (h *ExternalSourceHandler) List(c *gin.Context) {
	params := parseListParams(c)
	rows, total, err := h.sources.List(c.Request.Context(), params)
	if handleListError(c, err) {
		return
	}

	responses := make([]dto.ExternalSourceResponse, 0, len(rows))
	for _, row := range rows {
		responses = append(responses, dto.NewExternalSourceResponse(row))
	}

	httpapi.RespondList(c, http.StatusOK, responses, params.Page, params.Limit, total)
}

// Sync starts reading a source in the background.
func (h *ExternalSourceHandler) Sync(c *gin.Context) {
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}
	source, err := h.sources.Get(c.Request.Context(), id)
	if handleRepoError(c, err) {
		return
	}
	if !source.Enabled {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "source disabled", nil)
		return
	}
	job, err := h.jobs.Submit(c.Request.Context(), jobs.KindExternalSync, func(ctx context.Context) (any, error) {
		return h.syncer.Sync(ctx, source)
	})
	jobs.RespondSubmitted(c, job, err)
}
