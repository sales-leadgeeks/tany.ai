package repos

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// ProfileRepository defines data access behaviour for profile entity.
type ProfileRepository interface {
	Get(ctx context.Context) (models.Profile, error)
	Upsert(ctx context.Context, profile models.Profile) (models.Profile, error)
}

// NewProfileRepository constructs a ProfileRepository backed by SQL.
func NewProfileRepository(db *sqlx.DB) ProfileRepository {
	return &profileRepository{db: db}
}

type profileRepository struct {
	db *sqlx.DB
}

// A new site starts with nothing but a name.
const profileColumns = `id, name, COALESCE(title, '') AS title, COALESCE(bio, '') AS bio, COALESCE(email, '') AS email,
	COALESCE(phone, '') AS phone, COALESCE(location, '') AS location, COALESCE(avatar_url, '') AS avatar_url, updated_at`

func (r *profileRepository) Get(ctx context.Context) (models.Profile, error) {
	return r.one(ctx, `SELECT `+profileColumns+` FROM profile WHERE tenant_id = $1 ORDER BY updated_at DESC LIMIT 1`, tenant.ID(ctx))
}

// Upsert replaces the tenant's profile, or creates it.
func (r *profileRepository) Upsert(ctx context.Context, p models.Profile) (models.Profile, error) {
	if p.ID == uuid.Nil {
		existing, err := r.Get(ctx)
		switch {
		case err == nil:
			p.ID = existing.ID
		case errors.Is(err, ErrNotFound):
			p.ID = uuid.New()
		default:
			return models.Profile{}, err
		}
	}
	// The condition at the end leaves the profile of another tenant alone.
	return r.one(ctx, `INSERT INTO profile (tenant_id, id, name, title, bio, email, phone, location, avatar_url)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name, title = EXCLUDED.title, bio = EXCLUDED.bio, email = EXCLUDED.email,
    phone = EXCLUDED.phone, location = EXCLUDED.location, avatar_url = EXCLUDED.avatar_url, updated_at = NOW()
WHERE profile.tenant_id = EXCLUDED.tenant_id
RETURNING `+profileColumns,
		tenant.ID(ctx), p.ID, p.Name, p.Title, p.Bio, p.Email, p.Phone, p.Location, p.AvatarURL)
}

func (r *profileRepository) one(ctx context.Context, query string, args ...any) (models.Profile, error) {
	var profile models.Profile
	if err := r.db.GetContext(ctx, &profile, query, args...); err != nil {
		return models.Profile{}, notFoundOr(err)
	}
	return profile, nil
}
