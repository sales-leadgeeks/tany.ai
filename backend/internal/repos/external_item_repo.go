package repos

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// ExternalItemWithSource couples an external item with its source metadata.
type ExternalItemWithSource struct {
	models.ExternalItem
	SourceName    string `db:"source_name"`
	SourceBaseURL string `db:"source_base_url"`
}

// ExternalItemListParams controls listing behaviour.
type ExternalItemListParams struct {
	ListParams
	SourceID *uuid.UUID
	Kind     string
	Visible  *bool
	Search   string
}

// ExternalItemRepository defines persistence operations for external_items.
type ExternalItemRepository interface {
	Upsert(ctx context.Context, items []models.ExternalItem) error
	List(ctx context.Context, params ExternalItemListParams) ([]ExternalItemWithSource, int64, error)
	SetVisibility(ctx context.Context, id uuid.UUID, visible bool) (ExternalItemWithSource, error)
}

// NewExternalItemRepository constructs a repository instance.
func NewExternalItemRepository(db *sqlx.DB) ExternalItemRepository {
	return &externalItemRepository{db: db}
}

type externalItemRepository struct {
	db *sqlx.DB
}

func (r *externalItemRepository) Upsert(ctx context.Context, items []models.ExternalItem) error {
	if len(items) == 0 {
		return nil
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() {
		_ = tx.Rollback()
	}()

	// Reading the source with its tenant keeps an item from joining somebody else's.
	const query = `INSERT INTO external_items (tenant_id, source_id, kind, title, url, summary, content, metadata, published_at, hash, visible)
SELECT s.tenant_id, s.id, $3, $4, $5, $6, $7, $8, $9, $10, $11 FROM external_sources s WHERE s.id = $1 AND s.tenant_id = $2
ON CONFLICT (source_id, LOWER(url)) DO UPDATE SET
    title = EXCLUDED.title,
    hash = EXCLUDED.hash,
    summary = EXCLUDED.summary,
    content = EXCLUDED.content,
    metadata = EXCLUDED.metadata,
    published_at = EXCLUDED.published_at,
    updated_at = NOW()`

	for _, item := range items {
		if item.Metadata == nil {
			item.Metadata = models.JSONB{}
		}
		if err := execOne(ctx, tx, query, item.SourceID, tenant.ID(ctx), item.Kind, item.Title, item.URL, item.Summary, item.Content,
			item.Metadata, item.PublishedAt, item.Hash, item.Visible); err != nil {
			return err
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	return nil
}

func (r *externalItemRepository) List(ctx context.Context, params ExternalItemListParams) ([]ExternalItemWithSource, int64, error) {
	builder := strings.Builder{}
	builder.WriteString(`SELECT i.id, i.source_id, i.kind, i.title, i.url, i.summary, i.content, i.metadata, i.published_at, i.hash, i.visible, i.created_at, i.updated_at, s.name AS source_name, s.base_url AS source_base_url
FROM external_items i
JOIN external_sources s ON s.id = i.source_id
WHERE i.tenant_id = $1`)

	var where []string // besides the tenant
	args := []any{tenant.ID(ctx)}

	if params.SourceID != nil {
		where = append(where, fmt.Sprintf("i.source_id = $%d", len(args)+1))
		args = append(args, *params.SourceID)
	}
	if params.Kind != "" {
		where = append(where, fmt.Sprintf("LOWER(i.kind) = LOWER($%d)", len(args)+1))
		args = append(args, params.Kind)
	}
	if params.Visible != nil {
		where = append(where, fmt.Sprintf("i.visible = $%d", len(args)+1))
		args = append(args, *params.Visible)
	}
	if strings.TrimSpace(params.Search) != "" {
		where = append(where, fmt.Sprintf("(i.title ILIKE $%[1]d OR i.summary ILIKE $%[1]d OR i.url ILIKE $%[1]d)", len(args)+1))
		args = append(args, containsPattern(params.Search))
	}

	filter := ""
	for _, condition := range where {
		filter += " AND " + condition
	}
	builder.WriteString(filter)

	sortParams := params
	if sortParams.SortField == "" && sortParams.SortDir == "" {
		sortParams.SortDir = "desc"
	}

	orderBy, err := sortParams.ValidateSort(map[string]string{
		"published_at": "i.published_at",
		"updated_at":   "i.updated_at",
		"title":        "LOWER(i.title)",
	}, "published_at")
	if err != nil {
		return nil, 0, err
	}
	filterArgs := append([]any(nil), args...)

	builder.WriteString(" ORDER BY ")
	builder.WriteString(orderBy)
	builder.WriteString(fmt.Sprintf(", i.id LIMIT $%d OFFSET $%d", len(args)+1, len(args)+2))
	args = append(args, params.Limit, params.Offset())

	query := builder.String()
	rows := make([]ExternalItemWithSource, 0, params.Limit)
	if err := r.db.SelectContext(ctx, &rows, query, args...); err != nil {
		return nil, 0, err
	}

	var total int64
	if err := r.db.GetContext(ctx, &total, "SELECT COUNT(*) FROM external_items i WHERE i.tenant_id = $1"+filter, filterArgs...); err != nil {
		return nil, 0, err
	}

	return rows, total, nil
}

func (r *externalItemRepository) SetVisibility(ctx context.Context, id uuid.UUID, visible bool) (ExternalItemWithSource, error) {
	const query = `UPDATE external_items SET visible = $3, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING id, source_id, kind, title, url, summary, content, metadata, published_at, hash, visible, created_at, updated_at, (SELECT name FROM external_sources WHERE id = external_items.source_id) AS source_name, (SELECT base_url FROM external_sources WHERE id = external_items.source_id) AS source_base_url`
	var item ExternalItemWithSource
	if err := r.db.GetContext(ctx, &item, query, id, tenant.ID(ctx), visible); err != nil {
		if err == sql.ErrNoRows {
			return ExternalItemWithSource{}, ErrNotFound
		}
		return ExternalItemWithSource{}, err
	}
	return item, nil
}
