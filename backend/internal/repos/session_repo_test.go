package repos_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestSessionRepositoryScopesByOwner(t *testing.T) {
	ctx := context.Background()
	repo := repos.NewSessionRepository(testdb.New(t))

	mine, err := repo.Create(ctx, models.ChatSession{Title: "Milik A", OwnerHash: "a"})
	require.NoError(t, err)
	require.NotEqual(t, uuid.Nil, mine.ID)

	// The owner can do everything.
	opened, err := repo.Open(ctx, mine.ID, "a")
	require.NoError(t, err)
	require.Equal(t, "Milik A", opened.Title)
	renamed, err := repo.UpdateTitle(ctx, mine.ID, "a", "Judul baru")
	require.NoError(t, err)
	require.Equal(t, "Judul baru", renamed.Title)

	// Everyone else, including callers without a token, sees nothing.
	for _, other := range []string{"b", ""} {
		_, err = repo.Open(ctx, mine.ID, other)
		require.ErrorIs(t, err, repos.ErrNotFound)
		_, err = repo.UpdateTitle(ctx, mine.ID, other, "Dibajak")
		require.ErrorIs(t, err, repos.ErrNotFound)
		require.ErrorIs(t, repo.Delete(ctx, mine.ID, other), repos.ErrNotFound)
		list, err := repo.ListByOwner(ctx, other, 10)
		require.NoError(t, err)
		require.Empty(t, list)
	}

	require.NoError(t, repo.Delete(ctx, mine.ID, "a"))
	_, err = repo.Open(ctx, mine.ID, "a")
	require.ErrorIs(t, err, repos.ErrNotFound)
}

func TestSessionRepositoryClaimsUnownedSessions(t *testing.T) {
	ctx := context.Background()
	repo := repos.NewSessionRepository(testdb.New(t))
	id := uuid.New()
	_, err := repo.Create(ctx, models.ChatSession{ID: id, Title: "Lama"})
	require.NoError(t, err)

	// A caller without a token can use it, but does not take it over.
	_, err = repo.Open(ctx, id, "")
	require.NoError(t, err)

	_, err = repo.Open(ctx, id, "a")
	require.NoError(t, err)
	_, err = repo.Open(ctx, id, "b")
	require.ErrorIs(t, err, repos.ErrNotFound, "the first owner keeps it")
	_, err = repo.Open(ctx, id, "")
	require.ErrorIs(t, err, repos.ErrNotFound)
}

func TestSessionRepositoryListsMostRecentFirst(t *testing.T) {
	ctx := context.Background()
	db := testdb.New(t)
	repo := repos.NewSessionRepository(db)
	first, err := repo.Create(ctx, models.ChatSession{Title: "Pertama", OwnerHash: "a"})
	require.NoError(t, err)
	second, err := repo.Create(ctx, models.ChatSession{Title: "Kedua", OwnerHash: "a"})
	require.NoError(t, err)
	_, err = db.Exec(`UPDATE chat_sessions SET updated_at = NOW() - INTERVAL '1 hour'`)
	require.NoError(t, err)
	require.NoError(t, repo.Touch(ctx, first.ID))

	list, err := repo.ListByOwner(ctx, "a", 10)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{first.ID, second.ID}, []uuid.UUID{list[0].ID, list[1].ID})

	list, err = repo.ListByOwner(ctx, "a", 1)
	require.NoError(t, err)
	require.Len(t, list, 1)
}
