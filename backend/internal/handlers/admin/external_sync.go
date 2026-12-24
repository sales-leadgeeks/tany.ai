package admin

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/ingest"
)

// IngestService abstracts external sync behaviour for easier testing.
type IngestService interface {
	Sync(ctx context.Context, source ingest.Source) (ingest.Result, error)
}

// ExternalSourceHandler manages admin endpoints for external sources.
type ExternalSourceHandler struct {
	sources    repos.ExternalSourceRepository
	items      repos.ExternalItemRepository
	ingest     IngestService
	invalidate func()
	jobs       *jobs.Manager
}

// NewExternalSourceHandler constructs a handler.
func NewExternalSourceHandler(sources repos.ExternalSourceRepository, items repos.ExternalItemRepository, svc IngestService, invalidate func(), managers ...*jobs.Manager) *ExternalSourceHandler {
	var manager *jobs.Manager
	if len(managers) > 0 {
		manager = managers[0]
	}
	return &ExternalSourceHandler{sources: sources, items: items, ingest: svc, invalidate: invalidate, jobs: manager}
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

// Sync triggers ingestion for a specific source.
func (h *ExternalSourceHandler) Sync(c *gin.Context) {
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}

	source, err := h.sources.Get(c.Request.Context(), id)
	if err != nil {
		handleRepoError(c, err)
		return
	}
	if !source.Enabled {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "source disabled", nil)
		return
	}

	parsedURL, err := parseBaseURL(source.BaseURL)
	if err != nil {
		httpapi.RespondInvalid(c, map[string]string{"baseUrl": "must be a valid URL"})
		return
	}

	ingestSource := ingest.Source{
		ID:           source.ID,
		Name:         source.Name,
		BaseURL:      parsedURL,
		SourceType:   source.SourceType,
		ETag:         source.ETag,
		LastModified: source.LastModified,
	}

	if h.jobs != nil {
		job, err := h.jobs.Submit(jobs.KindExternalSync, func(ctx context.Context) (any, error) {
			return h.performSync(ctx, ingestSource)
		})
		if err != nil {
			if errors.Is(err, jobs.ErrActive) {
				httpapi.RespondError(c, http.StatusConflict, httpapi.ErrorCodeConflict, "another sync or reindex is already running", nil)
				return
			}
			httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to queue sync", nil)
			return
		}
		httpapi.RespondData(c, http.StatusAccepted, gin.H{
			"jobId":  job.ID,
			"type":   job.Kind,
			"status": job.Status,
		})
		return
	}

	outcome, err := h.performSync(c.Request.Context(), ingestSource)
	if err != nil {
		if errors.Is(err, repos.ErrNotFound) {
			handleRepoError(c, err)
			return
		}
		httpapi.RespondError(c, http.StatusBadGateway, httpapi.ErrorCodeExternal, "failed to sync source", nil)
		return
	}
	httpapi.RespondData(c, http.StatusOK, outcome)
}

type syncOutcome struct {
	Message       string     `json:"message"`
	ItemsUpserted int        `json:"itemsUpserted"`
	ETag          *string    `json:"etag,omitempty"`
	LastModified  *time.Time `json:"lastModified,omitempty"`
}

func (h *ExternalSourceHandler) performSync(ctx context.Context, source ingest.Source) (syncOutcome, error) {
	result, err := h.ingest.Sync(ctx, source)
	if err != nil {
		if errors.Is(err, ingest.ErrNotModified) {
			return syncOutcome{Message: "no changes"}, nil
		}
		return syncOutcome{}, err
	}

	if len(result.Items) > 0 {
		if err := h.items.Upsert(ctx, result.Items); err != nil {
			return syncOutcome{}, err
		}
	}

	if err := h.sources.UpdateSyncState(ctx, source.ID, result.ETag, result.LastModified, result.FetchedAt); err != nil {
		return syncOutcome{}, err
	}

	if h.invalidate != nil {
		h.invalidate()
	}

	return syncOutcome{
		Message:       "sync completed",
		ItemsUpserted: len(result.Items),
		ETag:          result.ETag,
		LastModified:  result.LastModified,
	}, nil
}

func parseBaseURL(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errors.New("base url required")
	}
	if !strings.HasPrefix(raw, "http://") && !strings.HasPrefix(raw, "https://") {
		raw = "https://" + raw
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return nil, err
	}
	parsed.Fragment = ""
	if parsed.Path == "" {
		parsed.Path = "/"
	}
	return parsed, nil
}

// SeedDefaults ensures default sources exist using repository implementation.
func SeedDefaults(repo repos.ExternalSourceRepository, defaults []models.ExternalSource) func() error {
	return func() error {
		return repo.EnsureDefaults(context.Background(), defaults)
	}
}
