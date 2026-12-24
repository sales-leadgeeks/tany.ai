package repos

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jmoiron/sqlx"
)

// SettingsRepository stores settings that admins change at run time, one JSON
// document per key.
type SettingsRepository struct {
	db *sqlx.DB
}

// NewSettingsRepository constructs a SettingsRepository.
func NewSettingsRepository(db *sqlx.DB) *SettingsRepository {
	return &SettingsRepository{db: db}
}

// Load decodes the document into target. Fields that it does not contain keep
// their value. It returns ErrNotFound when nothing is stored.
func (r *SettingsRepository) Load(ctx context.Context, key string, target any) (updatedAt time.Time, err error) {
	var row struct {
		Value     []byte    `db:"value"`
		UpdatedAt time.Time `db:"updated_at"`
	}
	err = r.db.GetContext(ctx, &row, `SELECT value, updated_at FROM app_settings WHERE key = $1`, key)
	if errors.Is(err, sql.ErrNoRows) {
		return time.Time{}, ErrNotFound
	}
	if err != nil {
		return time.Time{}, err
	}
	if err := json.Unmarshal(row.Value, target); err != nil {
		return time.Time{}, fmt.Errorf("decode setting %s: %w", key, err)
	}
	return row.UpdatedAt, nil
}

// Save replaces the document.
func (r *SettingsRepository) Save(ctx context.Context, key string, value any) error {
	document, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode setting %s: %w", key, err)
	}
	_, err = r.db.ExecContext(ctx, `
		INSERT INTO app_settings (key, value) VALUES ($1, $2)
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, key, document)
	return err
}

// Delete removes the document, which brings the defaults back.
func (r *SettingsRepository) Delete(ctx context.Context, key string) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM app_settings WHERE key = $1`, key)
	return err
}
