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
)

const (
	personalizationConfigKey = "personalization"
	defaultWeight            = 0.65
)

// Repository stores vectors and the personalization settings.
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
	if _, err := tx.ExecContext(ctx, `DELETE FROM embeddings`); err != nil {
		return err
	}
	for _, embedding := range embeddings {
		if embedding.Metadata == nil {
			embedding.Metadata = models.JSONB{}
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO embeddings (id, provider, model, kind, ref_id, content, vector, metadata)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			uuid.New(), model.Provider, model.Name, embedding.Kind, embedding.RefID, embedding.Content,
			pgvector.NewVector(embedding.Vector), embedding.Metadata); err != nil {
			return fmt.Errorf("store embedding of %s: %w", embedding.Kind, err)
		}
	}
	return tx.Commit()
}

func (r *sqlRepository) DeleteAll(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM embeddings`)
	return err
}

func (r *sqlRepository) Count(ctx context.Context, model Model) (int64, error) {
	var total int64
	err := r.db.GetContext(ctx, &total, `SELECT COUNT(*) FROM embeddings WHERE provider = $1 AND model = $2`, model.Provider, model.Name)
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
			WHERE provider = $2 AND model = $3
		) AS scored
		WHERE score >= $4
		ORDER BY score DESC, kind, id
		LIMIT $5`,
		pgvector.NewVector(vector), model.Provider, model.Name, minScore, limit)
	return rows, err
}

func (r *sqlRepository) LoadConfig(ctx context.Context) (models.EmbeddingConfig, error) {
	cfg := models.EmbeddingConfig{Weight: defaultWeight}
	var value []byte
	err := r.db.GetContext(ctx, &value, `SELECT value FROM embedding_config WHERE key = $1`, personalizationConfigKey)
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
		INSERT INTO embedding_config (key, value, updated_at)
		VALUES ($1, $2, now())
		ON CONFLICT (key) DO UPDATE
		SET value = embedding_config.value || EXCLUDED.value, updated_at = now()`,
		personalizationConfigKey, models.JSONB(changes))
	return err
}
