package repos

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// ExternalSourceRepository exposes DB operations for external_sources.
type ExternalSourceRepository interface {
	List(ctx context.Context, params ListParams) ([]models.ExternalSource, int64, error)
	Get(ctx context.Context, id uuid.UUID) (models.ExternalSource, error)
	Create(ctx context.Context, source models.ExternalSource) (models.ExternalSource, error)
	UpdateSyncState(ctx context.Context, id uuid.UUID, etag *string, lastModified *time.Time, syncedAt time.Time) error
	SetEnabled(ctx context.Context, id uuid.UUID, enabled bool) (models.ExternalSource, error)
	EnsureDefaults(ctx context.Context, defaults []models.ExternalSource) error
}

// NewExternalSourceRepository creates a SQL backed implementation.
func NewExternalSourceRepository(db *sqlx.DB) ExternalSourceRepository {
	return &externalSourceRepository{db: db}
}

type externalSourceRepository struct {
	db *sqlx.DB
}

const sourceColumns = `id, name, base_url, source_type, enabled, etag, last_modified, last_synced_at, created_at, updated_at`

func (r *externalSourceRepository) List(ctx context.Context, params ListParams) ([]models.ExternalSource, int64, error) {
	orderBy, err := params.ValidateSort(map[string]string{
		"name":       "LOWER(name)",
		"created_at": "created_at",
		"updated_at": "updated_at",
	}, "name")
	if err != nil {
		return nil, 0, err
	}
	sources := []models.ExternalSource{}
	if err := r.db.SelectContext(ctx, &sources,
		`SELECT `+sourceColumns+` FROM external_sources WHERE tenant_id = $1 ORDER BY `+orderBy+`, id LIMIT $2 OFFSET $3`,
		tenant.ID(ctx), params.Limit, params.Offset()); err != nil {
		return nil, 0, err
	}
	var total int64
	if err := r.db.GetContext(ctx, &total, `SELECT COUNT(*) FROM external_sources WHERE tenant_id = $1`, tenant.ID(ctx)); err != nil {
		return nil, 0, err
	}
	return sources, total, nil
}

func (r *externalSourceRepository) Get(ctx context.Context, id uuid.UUID) (models.ExternalSource, error) {
	return r.one(ctx, `SELECT `+sourceColumns+` FROM external_sources WHERE id = $1 AND tenant_id = $2`, id, tenant.ID(ctx))
}

func (r *externalSourceRepository) Create(ctx context.Context, source models.ExternalSource) (models.ExternalSource, error) {
	return r.one(ctx, `INSERT INTO external_sources (tenant_id, name, base_url, source_type, enabled, etag, last_modified, last_synced_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING `+sourceColumns,
		tenant.ID(ctx), source.Name, source.BaseURL, source.SourceType, source.Enabled, source.ETag, source.LastModified, source.LastSyncedAt)
}

func (r *externalSourceRepository) UpdateSyncState(ctx context.Context, id uuid.UUID, etag *string, lastModified *time.Time, syncedAt time.Time) error {
	return execOne(ctx, r.db, `UPDATE external_sources SET etag = $3, last_modified = $4, last_synced_at = $5, updated_at = NOW()
WHERE id = $1 AND tenant_id = $2`, id, tenant.ID(ctx), etag, lastModified, syncedAt)
}

func (r *externalSourceRepository) SetEnabled(ctx context.Context, id uuid.UUID, enabled bool) (models.ExternalSource, error) {
	return r.one(ctx, `UPDATE external_sources SET enabled = $3, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING `+sourceColumns,
		id, tenant.ID(ctx), enabled)
}

// EnsureDefaults creates the sources of the configuration, or updates those that
// exist under the same address.
func (r *externalSourceRepository) EnsureDefaults(ctx context.Context, defaults []models.ExternalSource) error {
	if len(defaults) == 0 {
		return nil
	}
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	for _, def := range defaults {
		if strings.TrimSpace(def.BaseURL) == "" || strings.TrimSpace(def.Name) == "" {
			continue
		}
		var existing uuid.UUID
		err := tx.GetContext(ctx, &existing, `SELECT id FROM external_sources WHERE tenant_id = $1 AND LOWER(base_url) = LOWER($2)`, tenant.ID(ctx), def.BaseURL)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			_, err = tx.ExecContext(ctx, `INSERT INTO external_sources (tenant_id, name, base_url, source_type, enabled)
VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`, tenant.ID(ctx), def.Name, def.BaseURL, def.SourceType, def.Enabled)
		case err == nil:
			_, err = tx.ExecContext(ctx, `UPDATE external_sources SET name = $3, source_type = $4, enabled = $5, updated_at = NOW()
WHERE id = $1 AND tenant_id = $2`, existing, tenant.ID(ctx), def.Name, def.SourceType, def.Enabled)
		}
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *externalSourceRepository) one(ctx context.Context, query string, args ...any) (models.ExternalSource, error) {
	var source models.ExternalSource
	if err := r.db.GetContext(ctx, &source, query, args...); err != nil {
		return models.ExternalSource{}, notFoundOr(err)
	}
	return source, nil
}
