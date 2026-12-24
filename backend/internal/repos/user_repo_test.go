package repos_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

var rotation = repos.RotationPolicy{Grace: 30 * time.Second, MaxSession: 30 * 24 * time.Hour}

type userFixture struct {
	t    *testing.T
	db   *sqlx.DB
	repo repos.UserRepository
	user uuid.UUID
}

func newUserFixture(t *testing.T) *userFixture {
	f := &userFixture{t: t, db: testdb.New(t), user: uuid.New()}
	f.repo = repos.NewUserRepository(f.db)
	f.db.MustExec(`INSERT INTO users (id, email, password_hash, name) VALUES ($1, 'Admin@Example.com', 'hash', 'Admin')`, f.user)
	f.db.MustExec(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'editor'), ($1, 'admin')`, f.user)
	return f
}

func (f *userFixture) token(hash string) models.RefreshToken {
	return models.RefreshToken{
		ID: uuid.New(), UserID: f.user, TokenHash: hash, FamilyID: uuid.New(),
		ExpiresAt: time.Now().Add(7 * 24 * time.Hour), SessionStartedAt: time.Now(),
	}
}

func (f *userFixture) signIn(hash string) {
	require.NoError(f.t, f.repo.CreateRefreshToken(context.Background(), f.token(hash)))
}

func (f *userFixture) rotate(from, to string) error {
	_, err := f.repo.RotateRefreshToken(context.Background(), from, f.token(to), rotation)
	return err
}

func TestUserRepositoryLookup(t *testing.T) {
	ctx := context.Background()
	f := newUserFixture(t)

	user, roles, err := f.repo.GetByEmail(ctx, " admin@example.COM ")
	require.NoError(t, err)
	require.Equal(t, f.user, user.ID)
	require.Equal(t, []string{"admin", "editor"}, roles)

	user, _, err = f.repo.GetByID(ctx, f.user)
	require.NoError(t, err)
	require.Equal(t, "Admin@Example.com", user.Email)

	_, _, err = f.repo.GetByEmail(ctx, "nobody@example.com")
	require.ErrorIs(t, err, repos.ErrNotFound)
	_, _, err = f.repo.GetByID(ctx, uuid.New())
	require.ErrorIs(t, err, repos.ErrNotFound)
	_, err = f.repo.SessionState(ctx, uuid.New())
	require.ErrorIs(t, err, repos.ErrNotFound)
}

func TestRotateRefreshToken(t *testing.T) {
	f := newUserFixture(t)
	f.signIn("a1")

	require.NoError(t, f.rotate("a1", "a2"))
	require.NoError(t, f.rotate("a2", "a3"))
	require.ErrorIs(t, f.rotate("unknown", "x"), repos.ErrNotFound)

	// Parallel requests carry the same token. That is not theft.
	require.NoError(t, f.rotate("a2", "a3b"))
	require.NoError(t, f.rotate("a3b", "a4"))
}

func TestRotateDetectsReuse(t *testing.T) {
	f := newUserFixture(t)
	f.signIn("a1")
	f.signIn("other-device")
	require.NoError(t, f.rotate("a1", "a2"))
	f.db.MustExec(`UPDATE refresh_tokens SET rotated_at = rotated_at - INTERVAL '31 seconds'`)

	require.ErrorIs(t, f.rotate("a1", "stolen"), repos.ErrTokenReused)
	// Nobody can tell the thief from the owner, so the session ends for both.
	require.ErrorIs(t, f.rotate("a2", "x"), repos.ErrSessionEnded)
	require.ErrorIs(t, f.rotate("a1", "x"), repos.ErrSessionEnded)
	require.NoError(t, f.rotate("other-device", "still-fine"))
}

func TestRotateRespectsExpiryAndSessionLimit(t *testing.T) {
	ctx := context.Background()
	f := newUserFixture(t)

	f.signIn("expired")
	f.db.MustExec(`UPDATE refresh_tokens SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = 'expired'`)
	require.ErrorIs(t, f.rotate("expired", "x"), repos.ErrSessionEnded)

	f.signIn("old")
	f.db.MustExec(`UPDATE refresh_tokens SET session_started_at = NOW() - INTERVAL '29 days' WHERE token_hash = 'old'`)
	next, err := f.repo.RotateRefreshToken(ctx, "old", f.token("last"), rotation)
	require.NoError(t, err)
	require.WithinDuration(t, time.Now().Add(24*time.Hour), next.ExpiresAt, time.Minute, "rotation cannot outlive the session")
	require.Equal(t, f.user, next.UserID)
}

func TestEndSession(t *testing.T) {
	ctx := context.Background()
	f := newUserFixture(t)
	f.signIn("a1")
	f.signIn("b1")
	require.NoError(t, f.rotate("a1", "a2"))

	require.NoError(t, f.repo.EndSession(ctx, "a2"))
	require.ErrorIs(t, f.rotate("a2", "x"), repos.ErrSessionEnded)
	require.ErrorIs(t, f.rotate("a1", "x"), repos.ErrSessionEnded, "the grace period does not revive an ended session")
	require.NoError(t, f.rotate("b1", "b2"))
	require.NoError(t, f.repo.EndSession(ctx, "unknown"))
}

func TestEndAllSessionsAndChangePassword(t *testing.T) {
	ctx := context.Background()
	f := newUserFixture(t)
	version := func() int {
		state, err := f.repo.SessionState(ctx, f.user)
		require.NoError(t, err)
		require.Equal(t, tenant.Default, state.TenantID)
		return state.Version
	}

	f.signIn("a1")
	f.signIn("b1")
	require.Equal(t, 0, version())
	require.NoError(t, f.repo.EndAllSessions(ctx, f.user))
	require.Equal(t, 1, version())
	require.ErrorIs(t, f.rotate("a1", "x"), repos.ErrSessionEnded)
	require.ErrorIs(t, f.rotate("b1", "x"), repos.ErrSessionEnded)

	f.signIn("c1")
	require.NoError(t, f.repo.ChangePassword(ctx, f.user, "new-hash"))
	require.Equal(t, 2, version())
	require.ErrorIs(t, f.rotate("c1", "x"), repos.ErrSessionEnded)
	user, _, err := f.repo.GetByID(ctx, f.user)
	require.NoError(t, err)
	require.Equal(t, "new-hash", user.PasswordHash)

	require.ErrorIs(t, f.repo.EndAllSessions(ctx, uuid.New()), repos.ErrNotFound)
}
