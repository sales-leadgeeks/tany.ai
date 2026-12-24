package embedding

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	pgvector "github.com/pgvector/pgvector-go"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

const (
	defaultWeight = 0.65
)

// Repository stores the vectors and the personalization settings of a tenant.
type Repository interface {
	// ReplaceAll swaps the whole index for the output of one model. The previous
	// index stays in use until the new one is complete.
	ReplaceAll(ctx context.Context, model Model, embeddings []models.Embedding) error
	DeleteAll(ctx context.Context) error
	// Count returns how many vectors of a model are stored.
	Count(ctx context.Context, model Model) (int64, error)
	// Similar returns the closest entries by cosine similarity, best first.
	Similar(ctx context.Context, model Model, vector []float32, limit int, minScore float64) ([]models.EmbeddingMatch, error)
	LoadConfig(ctx context.Context) (models.EmbeddingConfig, error)
	// UpdateConfig changes the given fields only, so an admin who changes the
	// weight does not undo what a running reindex records.
	UpdateConfig(ctx context.Context, changes map[string]any) error
}

// NewRepository builds a SQL-backed Repository implementation.
func NewRepository(db *sqlx.DB) Repository {
	return &sqlRepository{db: db}
}

type sqlRepository struct {
	db *sqlx.DB
}

func (r *sqlRepository) ReplaceAll(ctx context.Context, model Model, embeddings []models.Embedding) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `DELETE FROM embeddings WHERE tenant_id = $1`, tenant.ID(ctx)); err != nil {
		return err
	}
	for _, embedding := range embeddings {
		if embedding.Metadata == nil {
			embedding.Metadata = models.JSONB{}
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO embeddings (tenant_id, id, provider, model, kind, ref_id, content, vector, metadata)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
			tenant.ID(ctx), uuid.New(), model.Provider, model.Name, embedding.Kind, embedding.RefID, embedding.Content,
			pgvector.NewVector(embedding.Vector), embedding.Metadata); err != nil {
			return fmt.Errorf("store embedding of %s: %w", embedding.Kind, err)
		}
	}
	return tx.Commit()
}

func (r *sqlRepository) DeleteAll(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM embeddings WHERE tenant_id = $1`, tenant.ID(ctx))
	return err
}

func (r *sqlRepository) Count(ctx context.Context, model Model) (int64, error) {
	var total int64
	err := r.db.GetContext(ctx, &total, `SELECT COUNT(*) FROM embeddings WHERE tenant_id = $1 AND provider = $2 AND model = $3`, tenant.ID(ctx), model.Provider, model.Name)
	return total, err
}

func (r *sqlRepository) Similar(ctx context.Context, model Model, vector []float32, limit int, minScore float64) ([]models.EmbeddingMatch, error) {
	// <=> is the cosine distance: 0 for the same direction, 1 for unrelated.
	rows := make([]models.EmbeddingMatch, 0, limit)
	err := r.db.SelectContext(ctx, &rows, `
		SELECT id, kind, ref_id, content, metadata, score
		FROM (
			SELECT *, 1 - (vector <=> $1) AS score
			FROM embeddings
			WHERE provider = $2 AND model = $3 AND tenant_id = $6
		) AS scored
		WHERE score >= $4
		ORDER BY score DESC, kind, id
		LIMIT $5`,
		pgvector.NewVector(vector), model.Provider, model.Name, minScore, limit, tenant.ID(ctx))
	return rows, err
}

func (r *sqlRepository) LoadConfig(ctx context.Context) (models.EmbeddingConfig, error) {
	cfg := models.EmbeddingConfig{Weight: defaultWeight}
	var value []byte
	err := r.db.GetContext(ctx, &value, `SELECT personalization FROM tenants WHERE id = $1`, tenant.ID(ctx))
	if errors.Is(err, sql.ErrNoRows) {
		return cfg, nil
	}
	if err != nil {
		return cfg, err
	}
	if err := json.Unmarshal(value, &cfg); err != nil {
		return cfg, fmt.Errorf("decode embedding config: %w", err)
	}
	return cfg, nil
}

func (r *sqlRepository) UpdateConfig(ctx context.Context, changes map[string]any) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE tenants SET personalization = personalization || $2, updated_at = now() WHERE id = $1`,
		tenant.ID(ctx), models.JSONB(changes))
	return err
}
