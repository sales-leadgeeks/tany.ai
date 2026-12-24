package embedding

import (
	"context"
	"errors"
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

// Handler exposes admin endpoints for managing personalization embeddings.
type Handler struct {
	service    *Service
	knowledge  KnowledgeProvider
	invalidate func()
	jobs       *jobs.Manager
}

// NewHandler creates a new personalization handler.
func NewHandler(service *Service, knowledge KnowledgeProvider, invalidate func(), managers ...*jobs.Manager) *Handler {
	var manager *jobs.Manager
	if len(managers) > 0 {
		manager = managers[0]
	}
	return &Handler{service: service, knowledge: knowledge, invalidate: invalidate, jobs: manager}
}

// Summary returns personalization status metrics.
func (h *Handler) Summary(c *gin.Context) {
	summary, err := h.service.Summary(c.Request.Context())
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load personalization summary", nil)
		return
	}
	httpapi.RespondData(c, http.StatusOK, summary)
}

// Reindex rebuilds embeddings from the current knowledge base.
func (h *Handler) Reindex(c *gin.Context) {
	if h.service == nil || h.knowledge == nil {
		httpapi.RespondError(c, http.StatusServiceUnavailable, httpapi.ErrorCodeInternal, "personalization service unavailable", nil)
		return
	}
	if h.jobs != nil {
		job, err := h.jobs.Submit(jobs.KindReindex, func(ctx context.Context) (any, error) {
			base, _, _, err := h.knowledge.Get(ctx)
			if err != nil {
				return nil, err
			}
			count, err := h.service.Reindex(ctx, base)
			if err != nil {
				return nil, err
			}
			if h.invalidate != nil {
				h.invalidate()
			}
			return gin.H{"indexed": count}, nil
		})
		if err != nil {
			if errors.Is(err, jobs.ErrActive) {
				httpapi.RespondError(c, http.StatusConflict, httpapi.ErrorCodeConflict, "another sync or reindex is already running", nil)
				return
			}
			httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to queue reindex", nil)
			return
		}
		httpapi.RespondData(c, http.StatusAccepted, gin.H{
			"jobId":  job.ID,
			"type":   job.Kind,
			"status": job.Status,
		})
		return
	}

	base, _, _, err := h.knowledge.Get(c.Request.Context())
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return
	}
	count, err := h.service.Reindex(c.Request.Context(), base)
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, err.Error(), nil)
		return
	}
	if h.invalidate != nil {
		h.invalidate()
	}
	httpapi.RespondData(c, http.StatusAccepted, gin.H{"indexed": count})
}

// Reset removes all embeddings and clears caches.
func (h *Handler) Reset(c *gin.Context) {
	if h.service == nil {
		httpapi.RespondError(c, http.StatusServiceUnavailable, httpapi.ErrorCodeInternal, "personalization service unavailable", nil)
		return
	}
	if err := h.service.Reset(c.Request.Context()); err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, err.Error(), nil)
		return
	}
	if h.invalidate != nil {
		h.invalidate()
	}
	httpapi.RespondData(c, http.StatusAccepted, gin.H{"status": "reset"})
}

// UpdateWeight adjusts personalization weight multiplier.
func (h *Handler) UpdateWeight(c *gin.Context) {
	if h.service == nil {
		httpapi.RespondError(c, http.StatusServiceUnavailable, httpapi.ErrorCodeInternal, "personalization service unavailable", nil)
		return
	}
	var payload struct {
		Weight *float64 `json:"weight" binding:"required,min=0,max=1"`
	}
	if !httpapi.BindJSON(c, &payload) {
		return
	}
	weight, err := h.service.SetWeight(c.Request.Context(), *payload.Weight)
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, err.Error(), nil)
		return
	}
	httpapi.RespondData(c, http.StatusOK, gin.H{"weight": weight})
}
