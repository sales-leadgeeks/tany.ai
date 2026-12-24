package analytics

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestUsageSummary(t *testing.T) {
	db := testdb.New(t)
	store := NewUsageStore(db)
	cost := 0.25
	record := func(provider string, at time.Time, status CallStatus, cost *float64) {
		require.NoError(t, store.Record(testdb.Context(t), Call{
			Task:    TaskChat,
			Source:  ai.Source{Provider: provider, Model: provider + "-model"},
			Status:  status,
			Usage:   ai.Usage{PromptTokens: 100, CachedTokens: 40, CompletionTokens: 20, ThoughtTokens: 5},
			Latency: 1500 * time.Millisecond,
			CostUSD: cost,
		}))
		db.MustExec(`UPDATE ai_usage SET created_at = $1 WHERE id = (SELECT max(id) FROM ai_usage)`, at)
	}
	// Just before and after midnight UTC, in a zone where both are the same day.
	jakarta := time.FixedZone("WIB", 7*3600)
	record("openai", time.Date(2026, 12, 2, 6, 59, 0, 0, jakarta), CallOK, &cost)
	record("openai", time.Date(2026, 12, 2, 7, 1, 0, 0, jakarta), CallOK, &cost)
	record("openai", time.Date(2026, 12, 2, 8, 0, 0, 0, jakarta), CallError, &cost)
	record("gemini", time.Date(2026, 12, 2, 9, 0, 0, 0, jakarta), CallCancelled, nil)
	record("gemini", time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC), CallOK, &cost)

	december := RangeFilter{Start: time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC), End: time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)}
	summary, err := store.Summary(testdb.Context(t), december)
	require.NoError(t, err)
	require.Equal(t, UsageTotals{Calls: 4, Failed: 1, PromptTokens: 400, CachedTokens: 160, CompletionTokens: 80, ThoughtTokens: 20, CostUSD: 0.75, Unpriced: 1}, summary.Totals)
	require.Len(t, summary.Models, 2)
	require.Equal(t, "openai-model", summary.Models[0].Model, "the most expensive comes first")
	require.Len(t, summary.Daily, 3)
	require.True(t, summary.Daily[0].Date.Equal(december.Start))
	require.EqualValues(t, 1, summary.Daily[0].Calls)
	require.Equal(t, "gemini", summary.Daily[1].Provider)
	require.EqualValues(t, 2, summary.Daily[2].Calls)

	december.Provider = "gemini"
	summary, err = store.Summary(testdb.Context(t), december)
	require.NoError(t, err)
	require.EqualValues(t, 1, summary.Totals.Calls)

	summary, err = store.Summary(testdb.Context(t), RangeFilter{End: time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)})
	require.NoError(t, err)
	require.Zero(t, summary.Totals)
	require.NotNil(t, summary.Models, "an empty list, not null")
}
