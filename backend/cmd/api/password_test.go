package main

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestSetPassword(t *testing.T) {
	database := testdb.New(t)
	users, throttle := repos.NewUserRepository(database), repos.NewLoginThrottle(database)
	id, now := uuid.New(), time.Now().UTC()
	database.MustExec(`INSERT INTO users (id, email, password_hash) VALUES ($1, 'owner@example.com', 'lost')`, id)
	require.NoError(t, users.CreateRefreshToken(t.Context(), models.RefreshToken{
		ID: uuid.New(), UserID: id, TokenHash: "stolen", ExpiresAt: now.Add(time.Hour), FamilyID: uuid.New(), SessionStartedAt: now,
	}))
	locked := false
	for range 20 {
		wait, err := throttle.Begin(t.Context(), "owner@example.com")
		require.NoError(t, err)
		locked = locked || wait > 0
	}
	require.True(t, locked)

	require.ErrorContains(t, setPassword(t.Context(), database, "nobody@example.com", "correct horse battery"), "no account")
	require.ErrorContains(t, setPassword(t.Context(), database, "owner@example.com", "short"), "at least 12")
	require.NoError(t, setPassword(t.Context(), database, "Owner@example.com", "correct horse battery"))

	user, _, err := users.GetByID(t.Context(), id)
	require.NoError(t, err)
	require.NoError(t, auth.ComparePassword(user.PasswordHash, "correct horse battery"))
	require.Equal(t, 1, user.SessionVersion, "access tokens in use end")
	var open int
	require.NoError(t, database.Get(&open, `SELECT count(*) FROM refresh_tokens WHERE NOT revoked`))
	require.Zero(t, open)
	wait, err := throttle.Begin(t.Context(), "owner@example.com")
	require.NoError(t, err)
	require.Zero(t, wait)
}

func TestResetPasswordNeedsAnAccount(t *testing.T) {
	require.ErrorContains(t, resetPassword(nil, nil), "usage")
}
