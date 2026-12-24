package repos

import (
	"context"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

// LeadRepository stores contact requests.
type LeadRepository interface {
	Create(ctx context.Context, lead models.Lead) (models.Lead, error)
	List(ctx context.Context, params ListParams, search string) ([]models.Lead, int64, error)
	// Each streams every matching lead, newest first.
	Each(ctx context.Context, search string, visit func(models.Lead) error) error
	Delete(ctx context.Context, id uuid.UUID) error
}

// NewLeadRepository constructs a SQL-backed repository.
func NewLeadRepository(db *sqlx.DB) LeadRepository {
	return &leadRepository{db: db}
}

type leadRepository struct {
	db *sqlx.DB
}

const (
	leadColumns = `id, COALESCE(name, '') AS name, COALESCE(email, '') AS email,
		COALESCE(message, '') AS message, COALESCE(source, '') AS source, created_at`
	leadFilter = ` FROM leads WHERE ($1 = '%%' OR name ILIKE $1 OR email ILIKE $1 OR message ILIKE $1)`
)

func (r *leadRepository) Create(ctx context.Context, lead models.Lead) (models.Lead, error) {
	var created models.Lead
	err := r.db.GetContext(ctx, &created,
		`INSERT INTO leads (name, email, message, source) VALUES ($1, $2, $3, $4) RETURNING `+leadColumns,
		lead.Name, lead.Email, lead.Message, lead.Source)
	return created, err
}

func (r *leadRepository) List(ctx context.Context, params ListParams, search string) ([]models.Lead, int64, error) {
	if params.SortField == "" && params.SortDir == "" {
		params.SortDir = "desc"
	}
	orderBy, err := params.ValidateSort(map[string]string{
		"created_at": "created_at",
		"name":       "LOWER(name)",
	}, "created_at")
	if err != nil {
		return nil, 0, err
	}
	pattern := containsPattern(search)
	leads := []models.Lead{}
	if err := r.db.SelectContext(ctx, &leads,
		`SELECT `+leadColumns+leadFilter+` ORDER BY `+orderBy+`, id LIMIT $2 OFFSET $3`,
		pattern, params.Limit, params.Offset()); err != nil {
		return nil, 0, err
	}
	var total int64
	if err := r.db.GetContext(ctx, &total, `SELECT COUNT(*)`+leadFilter, pattern); err != nil {
		return nil, 0, err
	}
	return leads, total, nil
}

func (r *leadRepository) Each(ctx context.Context, search string, visit func(models.Lead) error) error {
	return eachRow(ctx, r.db, visit,
		`SELECT `+leadColumns+leadFilter+` ORDER BY created_at DESC, id`, containsPattern(search))
}

func (r *leadRepository) Delete(ctx context.Context, id uuid.UUID) error {
	return execOne(ctx, r.db, `DELETE FROM leads WHERE id = $1`, id)
}
