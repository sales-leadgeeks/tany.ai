package embedding

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// stubModels answers with one model that counts how often it is used.
type stubModels struct {
	name   string
	calls  int
	failAt int
	length int
	err    error
}

func (s *stubModels) EmbeddingModel(context.Context) (Model, error) {
	return Model{Provider: "stub", Name: s.name, Embed: func(context.Context, string) ([]float32, error) {
		s.calls++
		if s.calls == s.failAt {
			return nil, errors.New("provider unavailable")
		}
		return direction(1, 0)[:s.length], nil
	}}, s.err
}

func newStubModels() *stubModels {
	return &stubModels{name: "one", length: ai.EmbeddingDimensions}
}

func newService(t *testing.T, models Models) *Service {
	t.Helper()
	return NewService(NewRepository(testdb.New(t)), models, Options{Enabled: true, Dimension: ai.EmbeddingDimensions})
}

var base = kb.KnowledgeBase{
	Profile:  kb.Profile{Name: "Noah", Title: "AI Engineer", Bio: "Suka menulis dengan tone hangat."},
	Services: []kb.Service{{ID: uuid.NewString(), Name: "AI Consultation", Description: "Diskusi strategi AI."}},
}

func TestReindexMakesPersonalizationWork(t *testing.T) {
	models := newStubModels()
	service := newService(t, models)

	summary, err := service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.True(t, summary.Enabled)
	require.True(t, summary.NeedsReindex)
	result, err := service.Personalize(testdb.Context(t), "Apa gaya bicaramu?")
	require.NoError(t, err)
	require.Empty(t, result.Snippets)
	require.Zero(t, models.calls, "nothing to compare with, so nothing to pay for")

	count, err := service.Reindex(testdb.Context(t), base)
	require.NoError(t, err)
	require.Equal(t, 2, count)
	summary, err = service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.False(t, summary.NeedsReindex)
	require.EqualValues(t, 2, summary.Count)
	require.WithinDuration(t, time.Now(), *summary.LastReindexedAt, time.Minute)

	result, err = service.Personalize(testdb.Context(t), "Apa gaya bicaramu?")
	require.NoError(t, err)
	require.True(t, result.Enabled)
	require.Equal(t, "stub", result.Provider)
	require.InDelta(t, 0.65, result.Weight, 1e-9)
	require.Len(t, result.Snippets, 2)
}

func TestPersonalizeCachesUntilSomethingChanges(t *testing.T) {
	models := newStubModels()
	service := newService(t, models)
	ask := func(question string) (calls int) {
		before := models.calls
		_, err := service.Personalize(testdb.Context(t), question)
		require.NoError(t, err)
		return models.calls - before
	}
	_, err := service.Reindex(testdb.Context(t), base)
	require.NoError(t, err)

	require.Equal(t, 1, ask("Halo"))
	require.Zero(t, ask(" halo "))

	// Another instance sharing the database notices a reindex.
	other := NewService(service.repo, models, service.opts)
	_, err = other.Reindex(testdb.Context(t), base)
	require.NoError(t, err)
	require.Equal(t, 1, ask("Halo"), "the index is new")

	models.name = "two"
	require.Equal(t, 1, ask("Halo"), "the model is new")

	_, err = service.SetWeight(testdb.Context(t), 0)
	require.NoError(t, err)
	require.Zero(t, ask("Pertanyaan baru"), "without weight the result would be ignored")
}

func TestCacheIsBounded(t *testing.T) {
	service := newService(t, newStubModels())
	for i := range maxCachedQuestions + 10 {
		service.storeCache(cacheKey(tenant.Default, Model{}, time.Time{}, fmt.Sprint(i)), nil)
	}
	require.LessOrEqual(t, len(service.cache), maxCachedQuestions)
}

func TestSwitchingTheModelNeedsAReindex(t *testing.T) {
	models := newStubModels()
	service := newService(t, models)
	_, err := service.Reindex(testdb.Context(t), base)
	require.NoError(t, err)

	models.name = "two"
	summary, err := service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.Equal(t, "two", summary.Model)
	require.True(t, summary.NeedsReindex)
	result, err := service.Personalize(testdb.Context(t), "Halo")
	require.NoError(t, err)
	require.Empty(t, result.Snippets)
}

func TestFailedReindexKeepsThePreviousOne(t *testing.T) {
	models := newStubModels()
	service := newService(t, models)
	_, err := service.Reindex(testdb.Context(t), base)
	require.NoError(t, err)

	models.failAt = models.calls + 2
	_, err = service.Reindex(testdb.Context(t), base)
	require.ErrorContains(t, err, "provider unavailable")
	models.length = 3
	_, err = service.Reindex(testdb.Context(t), base)
	require.ErrorContains(t, err, "dimension mismatch")

	summary, err := service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.EqualValues(t, 2, summary.Count)
}

func TestResetRemovesTheIndex(t *testing.T) {
	service := newService(t, newStubModels())
	_, err := service.Reindex(testdb.Context(t), base)
	require.NoError(t, err)
	require.NoError(t, service.Reset(testdb.Context(t)))
	summary, err := service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.Zero(t, summary.Count)
	require.Nil(t, summary.LastReindexedAt)
	require.NotNil(t, summary.LastResetAt)
}

func TestWithoutAProviderPersonalizationIsOff(t *testing.T) {
	service := newService(t, &stubModels{err: ErrProviderMissing})
	summary, err := service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.False(t, summary.Enabled)
	require.False(t, summary.NeedsReindex)
	result, err := service.Personalize(testdb.Context(t), "Halo")
	require.NoError(t, err)
	require.False(t, result.Enabled)
	_, err = service.Reindex(testdb.Context(t), base)
	require.ErrorIs(t, err, ErrProviderMissing)
}

func TestEverythingPublicIsIndexed(t *testing.T) {
	id := uuid.New()
	entries := gatherEntries(kb.KnowledgeBase{
		Profile:  kb.Profile{Name: "Noah", Location: "Bandung"},
		Services: []kb.Service{{ID: id.String(), Name: "Website", PriceRange: []string{"IDR 1", "IDR 2"}, DurationLabel: "2 minggu"}, {Name: " "}},
		Projects: []kb.Project{{ID: id.String(), Title: "Toko", Description: "Belanja", TechStack: []string{"Go", "React"}, ProjectURL: "https://toko.example", IsFeatured: true}, {}},
		Posts:    []kb.Post{{ID: "external", Title: "Menulis", Summary: "Singkat", Source: "Blog", PublishedAt: time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)}, {}},
	})
	kinds := make([]string, len(entries))
	for i, entry := range entries {
		kinds[i] = entry.Kind
	}
	require.Equal(t, []string{"profile", "service", "project", "post"}, kinds, "records without a name say nothing")
	require.Contains(t, entries[1].Content, "Rentang harga: IDR 1 - IDR 2. Durasi: 2 minggu")
	require.Contains(t, entries[2].Content, "Proyek: Toko. Ringkasan: Belanja. Teknologi: Go, React. URL: https://toko.example")
	require.Contains(t, entries[3].Content, "Tulisan: Menulis. Inti: Singkat. Sumber: Blog. Terbit: 2026-02-01")
	require.Equal(t, &id, entries[2].RefID)
	require.Nil(t, entries[3].RefID)
	require.Empty(t, gatherEntries(kb.KnowledgeBase{}))
}
