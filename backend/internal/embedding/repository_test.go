package embedding

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

var (
	modelA = Model{Provider: "openai", Name: "a"}
	modelB = Model{Provider: "gemini", Name: "b"}
)

// direction returns a vector in the plane of the first two dimensions.
func direction(x, y float32) []float32 {
	vector := make([]float32, ai.EmbeddingDimensions)
	vector[0], vector[1] = x, y
	return vector
}

func TestSimilarRanksByCosineSimilarity(t *testing.T) {
	repo := NewRepository(testdb.New(t))
	require.NoError(t, repo.ReplaceAll(testdb.Context(t), modelA, []models.Embedding{
		{Kind: "opposite", Content: "-", Vector: direction(-1, 0)},
		{Kind: "unrelated", Content: "-", Vector: direction(0, 1)},
		{Kind: "close", Content: "-", Vector: direction(0.6, 0.8)},
		{Kind: "same", Content: "same", Vector: direction(1, 0), Metadata: models.JSONB{"name": "Noah"}},
		// Length does not matter, only the direction does.
		{Kind: "long", Content: "-", Vector: direction(8, 6)},
	}))

	matches, err := repo.Similar(testdb.Context(t), modelA, direction(1, 0), 10, 0.5)
	require.NoError(t, err)
	require.Len(t, matches, 3, "unrelated and opposite entries are filtered out")
	for i, want := range []struct {
		kind  string
		score float64
	}{{"same", 1}, {"long", 0.8}, {"close", 0.6}} {
		require.Equal(t, want.kind, matches[i].Kind)
		require.InDelta(t, want.score, matches[i].Score, 1e-6)
	}
	require.Equal(t, "Noah", matches[0].Metadata["name"])

	matches, err = repo.Similar(testdb.Context(t), modelA, direction(1, 0), 1, -1)
	require.NoError(t, err)
	require.Len(t, matches, 1)
	require.Equal(t, "same", matches[0].Kind)
}

func TestVectorsOfAnotherModelAreNeverCompared(t *testing.T) {
	db := testdb.New(t)
	repo := NewRepository(db)
	require.NoError(t, repo.ReplaceAll(testdb.Context(t), modelA, []models.Embedding{{Kind: "a", Content: "-", Vector: direction(1, 0)}}))

	count, err := repo.Count(testdb.Context(t), modelB)
	require.NoError(t, err)
	require.Zero(t, count)
	matches, err := repo.Similar(testdb.Context(t), modelB, direction(1, 0), 5, 0)
	require.NoError(t, err)
	require.Empty(t, matches)

	require.NoError(t, repo.ReplaceAll(testdb.Context(t), modelB, []models.Embedding{{Kind: "b", Content: "-", Vector: direction(1, 0)}}))
	var total int
	require.NoError(t, db.Get(&total, `SELECT COUNT(*) FROM embeddings`))
	require.Equal(t, 1, total, "a reindex removes the vectors of the previous model")
}

func TestReplaceAllKeepsTheOldIndexWhenItFails(t *testing.T) {
	repo := NewRepository(testdb.New(t))
	require.NoError(t, repo.ReplaceAll(testdb.Context(t), modelA, []models.Embedding{{Kind: "old", Content: "-", Vector: direction(1, 0)}}))

	twice := uuid.New()
	err := repo.ReplaceAll(testdb.Context(t), modelA, []models.Embedding{
		{Kind: "service", RefID: &twice, Content: "-", Vector: direction(1, 0)},
		{Kind: "service", RefID: &twice, Content: "-", Vector: direction(1, 0)},
	})
	require.Error(t, err)
	matches, err := repo.Similar(testdb.Context(t), modelA, direction(1, 0), 5, 0)
	require.NoError(t, err)
	require.Len(t, matches, 1)
	require.Equal(t, "old", matches[0].Kind)

	require.NoError(t, repo.DeleteAll(testdb.Context(t)))
	count, err := repo.Count(testdb.Context(t), modelA)
	require.NoError(t, err)
	require.Zero(t, count)
}

func TestUpdateConfigChangesOnlyTheGivenFields(t *testing.T) {
	db := testdb.New(t)
	repo := NewRepository(db)
	cfg, err := repo.LoadConfig(testdb.Context(t))
	require.NoError(t, err)
	require.InDelta(t, 0.65, cfg.Weight, 1e-9)
	require.Nil(t, cfg.LastReindexedAt)

	now := time.Now().UTC().Truncate(time.Second)
	require.NoError(t, repo.UpdateConfig(testdb.Context(t), map[string]any{"lastReindexedAt": now}))
	require.NoError(t, repo.UpdateConfig(testdb.Context(t), map[string]any{"weight": 0}))
	cfg, err = repo.LoadConfig(testdb.Context(t))
	require.NoError(t, err)
	require.Zero(t, cfg.Weight, "zero is a choice, not a missing value")
	require.True(t, now.Equal(*cfg.LastReindexedAt))

	neighbour := uuid.New()
	db.MustExec(`INSERT INTO tenants (id, name) VALUES ($1, 'Neighbour')`, neighbour)
	cfg, err = repo.LoadConfig(tenant.With(t.Context(), neighbour))
	require.NoError(t, err)
	require.InDelta(t, 0.65, cfg.Weight, 1e-9, "every tenant has its own weight")
}
