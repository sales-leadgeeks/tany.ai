package embedding

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
)

// KnowledgeProvider exposes the subset of Aggregator behaviour required by the handler.
type KnowledgeProvider interface {
	Get(ctx context.Context) (kb.KnowledgeBase, string, bool, error)
}

// JobSubmitter starts background jobs.
type JobSubmitter interface {
	Submit(ctx context.Context, kind jobs.Kind, work jobs.Work) (jobs.Job, error)
}

// Handler exposes admin endpoints for managing personalization embeddings.
type Handler struct {
	service    *Service
	knowledge  KnowledgeProvider
	invalidate func(context.Context)
	jobs       JobSubmitter
}

// NewHandler creates a new personalization handler.
func NewHandler(service *Service, knowledge KnowledgeProvider, invalidate func(context.Context), submitter JobSubmitter) *Handler {
	return &Handler{service: service, knowledge: knowledge, invalidate: invalidate, jobs: submitter}
}

// Summary returns personalization status metrics.
func (h *Handler) Summary(c *gin.Context) {
	summary, err := h.service.Summary(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, summary)
}

// Reindex starts rebuilding the embeddings from the current knowledge base.
func (h *Handler) Reindex(c *gin.Context) {
	job, err := h.jobs.Submit(c.Request.Context(), jobs.KindReindex, func(ctx context.Context) (any, error) {
		base, _, _, err := h.knowledge.Get(ctx)
		if err != nil {
			return nil, err
		}
		count, err := h.service.Reindex(ctx, base)
		if err != nil {
			return nil, err
		}
		h.invalidate(ctx)
		return gin.H{"indexed": count}, nil
	})
	jobs.RespondSubmitted(c, job, err)
}

// Reset removes all embeddings and clears caches.
func (h *Handler) Reset(c *gin.Context) {
	if err := h.service.Reset(c.Request.Context()); err != nil {
		h.fail(c, err)
		return
	}
	h.invalidate(c.Request.Context())
	httpapi.RespondData(c, http.StatusAccepted, gin.H{"status": "reset"})
}

// UpdateWeight adjusts personalization weight multiplier.
func (h *Handler) UpdateWeight(c *gin.Context) {
	var payload struct {
		Weight *float64 `json:"weight" binding:"required,min=0,max=1"`
	}
	if !httpapi.BindJSON(c, &payload) {
		return
	}
	weight, err := h.service.SetWeight(c.Request.Context(), *payload.Weight)
	if err != nil {
		h.fail(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, gin.H{"weight": weight})
}

func (h *Handler) fail(c *gin.Context, err error) {
	slog.ErrorContext(c.Request.Context(), "personalization_failed", "route", c.FullPath(), "error", err)
	httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
}
