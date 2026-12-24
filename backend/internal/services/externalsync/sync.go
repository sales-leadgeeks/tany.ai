// Package externalsync stores what the ingest service finds on external sites.
// The admin API and the external-sync command share it.
package externalsync

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/ingest"
)

// Fetcher reads the content of an external site.
type Fetcher interface {
	Sync(ctx context.Context, source ingest.Source) (ingest.Result, error)
}

// Syncer copies external content into the knowledge base. Repeating a sync is
// safe: items are matched by source and URL.
type Syncer struct {
	Sources repos.ExternalSourceRepository
	Items   repos.ExternalItemRepository
	Fetcher Fetcher
	// Invalidate is called after content changed. It may be nil.
	Invalidate func(context.Context)
}

// EnsureDefaults adds the configured sources.
func (s *Syncer) EnsureDefaults(ctx context.Context, seeds []config.ExternalSourceSeed) error {
	defaults := make([]models.ExternalSource, 0, len(seeds))
	for _, seed := range seeds {
		source := models.ExternalSource{
			Name: strings.TrimSpace(seed.Name), BaseURL: strings.TrimSpace(seed.BaseURL),
			SourceType: strings.TrimSpace(seed.SourceType), Enabled: seed.Enabled,
		}
		if source.Name == "" || source.BaseURL == "" {
			continue
		}
		if source.SourceType == "" {
			source.SourceType = "auto"
		}
		defaults = append(defaults, source)
	}
	return s.Sources.EnsureDefaults(ctx, defaults)
}

// Outcome describes one completed sync.
type Outcome struct {
	Message       string     `json:"message"`
	ItemsUpserted int        `json:"itemsUpserted"`
	ETag          *string    `json:"etag,omitempty"`
	LastModified  *time.Time `json:"lastModified,omitempty"`
}

// Sync updates the content of one source.
func (s *Syncer) Sync(ctx context.Context, source models.ExternalSource) (Outcome, error) {
	base, err := parseBaseURL(source.BaseURL)
	if err != nil {
		return Outcome{}, fmt.Errorf("source %s: %w", source.Name, err)
	}
	result, err := s.Fetcher.Sync(ctx, ingest.Source{
		ID: source.ID, Name: source.Name, BaseURL: base, SourceType: source.SourceType,
		ETag: source.ETag, LastModified: source.LastModified,
	})
	if errors.Is(err, ingest.ErrNotModified) {
		return Outcome{Message: "no changes"}, nil
	}
	if err != nil {
		return Outcome{}, err
	}

	if len(result.Items) > 0 {
		if err := s.Items.Upsert(ctx, result.Items); err != nil {
			return Outcome{}, err
		}
		if s.Invalidate != nil {
			s.Invalidate(ctx)
		}
	}
	if result.FailedPages > 0 {
		// Without the markers the next sync reads every page again.
		result.ETag, result.LastModified = nil, nil
	}
	if err := s.Sources.UpdateSyncState(ctx, source.ID, result.ETag, result.LastModified, result.FetchedAt); err != nil {
		return Outcome{}, err
	}
	message := "sync completed"
	if result.FailedPages > 0 {
		message = fmt.Sprintf("sync completed, but %d pages could not be read", result.FailedPages)
	}
	return Outcome{Message: message, ItemsUpserted: len(result.Items), ETag: result.ETag, LastModified: result.LastModified}, nil
}

// Report is the outcome of one source in SyncAll.
type Report struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Error string `json:"error,omitempty"`
	Outcome
}

// SyncAll updates every enabled source. A failing source does not stop the
// others, but makes SyncAll return an error at the end.
func (s *Syncer) SyncAll(ctx context.Context) ([]Report, error) {
	var reports []Report
	var errs []error
	const limit = 100
	for page := 1; ; page++ {
		sources, total, err := s.Sources.List(ctx, repos.ListParams{Page: page, Limit: limit, SortField: "name"})
		if err != nil {
			return reports, err
		}
		for _, source := range sources {
			if !source.Enabled {
				continue
			}
			report := Report{ID: source.ID.String(), Name: source.Name}
			if report.Outcome, err = s.Sync(ctx, source); err != nil {
				slog.ErrorContext(ctx, "external_sync_failed", "source", source.Name, "error", err)
				report.Error = err.Error()
				errs = append(errs, fmt.Errorf("%s: %w", source.Name, err))
			}
			reports = append(reports, report)
		}
		if int64(page*limit) >= total {
			return reports, errors.Join(errs...)
		}
	}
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
