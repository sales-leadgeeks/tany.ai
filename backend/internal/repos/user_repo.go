package repos

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

var (
	// ErrSessionEnded means a refresh token is expired or was revoked on purpose.
	ErrSessionEnded = errors.New("session has ended")
	// ErrTokenReused means a refresh token was presented again after it had been
	// exchanged, so somebody has a copy. Its whole session has been ended.
	ErrTokenReused = errors.New("refresh token reused")
)

// RotationPolicy bounds how refresh tokens are exchanged.
type RotationPolicy struct {
	// Grace accepts a token again shortly after its rotation. Parallel requests
	// from one browser all carry the same token.
	Grace time.Duration
	// MaxSession is how long a session can be extended by rotation.
	MaxSession time.Duration
}

// UserRepository exposes persistence operations for users and refresh tokens. An
// email address belongs to one account in the whole installation, and the account
// decides the tenant. That is why these queries do not have one.
type UserRepository interface {
	GetByEmail(ctx context.Context, email string) (models.User, []string, error)
	GetByID(ctx context.Context, id uuid.UUID) (models.User, []string, error)
	SessionState(ctx context.Context, id uuid.UUID) (SessionState, error)
	CreateRefreshToken(ctx context.Context, token models.RefreshToken) error
	RotateRefreshToken(ctx context.Context, hash string, next models.RefreshToken, policy RotationPolicy) (models.RefreshToken, error)
	EndSession(ctx context.Context, hash string) error
	EndAllSessions(ctx context.Context, id uuid.UUID) error
	ChangePassword(ctx context.Context, id uuid.UUID, passwordHash string) error
}

// NewUserRepository constructs a SQL-backed user repository.
func NewUserRepository(db *sqlx.DB) UserRepository {
	return &userRepository{db: db}
}

type userRepository struct {
	db *sqlx.DB
}

const userColumns = `id, tenant_id, email, password_hash, name, session_version, created_at, updated_at`

func (r *userRepository) GetByEmail(ctx context.Context, email string) (models.User, []string, error) {
	return r.get(ctx, `SELECT `+userColumns+` FROM users WHERE LOWER(email) = LOWER($1)`, strings.TrimSpace(email))
}

func (r *userRepository) GetByID(ctx context.Context, id uuid.UUID) (models.User, []string, error) {
	return r.get(ctx, `SELECT `+userColumns+` FROM users WHERE id = $1`, id)
}

func (r *userRepository) get(ctx context.Context, query string, arg any) (models.User, []string, error) {
	var user models.User
	if err := r.db.GetContext(ctx, &user, query, arg); err != nil {
		return models.User{}, nil, notFoundOr(err)
	}
	var roles []string
	if err := r.db.SelectContext(ctx, &roles, `SELECT role FROM user_roles WHERE user_id = $1 ORDER BY role`, user.ID); err != nil {
		return models.User{}, nil, err
	}
	return user, roles, nil
}

// SessionState is what a request with an access token has to be checked against.
type SessionState struct {
	// Version is what the token must carry to be valid.
	Version int `db:"session_version"`
	// TenantID is whose data the user works with.
	TenantID uuid.UUID `db:"tenant_id"`
}

func (r *userRepository) SessionState(ctx context.Context, id uuid.UUID) (SessionState, error) {
	var state SessionState
	err := r.db.GetContext(ctx, &state, `SELECT session_version, tenant_id FROM users WHERE id = $1`, id)
	return state, notFoundOr(err)
}

const insertRefreshToken = `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, family_id, session_started_at)
VALUES ($1, $2, $3, $4, $5, $6)`

// CreateRefreshToken starts a new session.
func (r *userRepository) CreateRefreshToken(ctx context.Context, token models.RefreshToken) error {
	_, err := r.db.ExecContext(ctx, insertRefreshToken,
		token.ID, token.UserID, token.TokenHash, token.ExpiresAt, token.FamilyID, token.SessionStartedAt)
	return err
}

// RotateRefreshToken exchanges the token with the given hash for next, and
// returns the stored next token. Only ID, TokenHash and ExpiresAt of next are
// used; the rest comes from the old token.
func (r *userRepository) RotateRefreshToken(ctx context.Context, hash string, next models.RefreshToken, policy RotationPolicy) (models.RefreshToken, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return models.RefreshToken{}, err
	}
	defer func() { _ = tx.Rollback() }()

	// The lock makes parallel requests with one token take turns.
	var current models.RefreshToken
	if err := tx.GetContext(ctx, &current, `SELECT id, user_id, token_hash, expires_at, revoked, created_at, family_id, session_started_at, rotated_at
FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`, hash); err != nil {
		return models.RefreshToken{}, notFoundOr(err)
	}

	now := time.Now().UTC()
	switch {
	case !current.ExpiresAt.After(now), current.Revoked && current.RotatedAt == nil:
		return models.RefreshToken{}, ErrSessionEnded
	case current.Revoked && now.Sub(*current.RotatedAt) > policy.Grace:
		if err := endFamily(ctx, tx, current.FamilyID); err != nil {
			return models.RefreshToken{}, err
		}
		if err := tx.Commit(); err != nil {
			return models.RefreshToken{}, err
		}
		return models.RefreshToken{}, ErrTokenReused
	case !current.Revoked:
		if _, err := tx.ExecContext(ctx, `UPDATE refresh_tokens SET revoked = TRUE, rotated_at = $2 WHERE id = $1`, current.ID, now); err != nil {
			return models.RefreshToken{}, err
		}
	}

	next.UserID, next.FamilyID, next.SessionStartedAt = current.UserID, current.FamilyID, current.SessionStartedAt
	if limit := current.SessionStartedAt.Add(policy.MaxSession); next.ExpiresAt.After(limit) {
		next.ExpiresAt = limit
	}
	if !next.ExpiresAt.After(now) {
		return models.RefreshToken{}, ErrSessionEnded
	}
	if _, err := tx.ExecContext(ctx, insertRefreshToken,
		next.ID, next.UserID, next.TokenHash, next.ExpiresAt, next.FamilyID, next.SessionStartedAt); err != nil {
		return models.RefreshToken{}, err
	}
	return next, tx.Commit()
}

// EndSession revokes the session that the token with the given hash belongs to.
func (r *userRepository) EndSession(ctx context.Context, hash string) error {
	_, err := r.db.ExecContext(ctx, `UPDATE refresh_tokens SET revoked = TRUE, rotated_at = NULL
WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`, hash)
	return err
}

// Clearing rotated_at marks the tokens as ended rather than exchanged.
func endFamily(ctx context.Context, tx *sqlx.Tx, family uuid.UUID) error {
	_, err := tx.ExecContext(ctx, `UPDATE refresh_tokens SET revoked = TRUE, rotated_at = NULL WHERE family_id = $1`, family)
	return err
}

// EndAllSessions revokes every refresh token and access token of a user.
func (r *userRepository) EndAllSessions(ctx context.Context, id uuid.UUID) error {
	return r.endAllSessions(ctx, `UPDATE users SET session_version = session_version + 1 WHERE id = $1`, id)
}

// ChangePassword stores a new password hash and ends every session, so a stolen
// session does not survive the change.
func (r *userRepository) ChangePassword(ctx context.Context, id uuid.UUID, passwordHash string) error {
	return r.endAllSessions(ctx, `UPDATE users SET session_version = session_version + 1, password_hash = $2, updated_at = NOW() WHERE id = $1`, id, passwordHash)
}

func (r *userRepository) endAllSessions(ctx context.Context, updateUser string, args ...any) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	result, err := tx.ExecContext(ctx, updateUser, args...)
	if err != nil {
		return err
	}
	if count, err := result.RowsAffected(); err != nil {
		return err
	} else if count == 0 {
		return ErrNotFound
	}
	if _, err := tx.ExecContext(ctx, `UPDATE refresh_tokens SET revoked = TRUE, rotated_at = NULL WHERE user_id = $1`, args[0]); err != nil {
		return err
	}
	return tx.Commit()
}
