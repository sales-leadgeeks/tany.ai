package ai

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func conversation(turns int, text string) Request {
	r := Request{System: "Be brief.", MaxTokens: 1000}
	for range turns {
		r.Messages = append(r.Messages, Message{RoleUser, text}, Message{RoleAssistant, text})
	}
	r.Messages = append(r.Messages, Message{RoleUser, "And now?"})
	return r
}

func TestEstimateTokensErrsOnTheHighSide(t *testing.T) {
	// Counts of real tokenizers for these texts are about 11, 12 and 7.
	require.GreaterOrEqual(t, EstimateTokens("The quick brown fox jumps over the lazy dog."), 11)
	require.GreaterOrEqual(t, EstimateTokens("Berapa harga pembuatan situs web?"), 11)
	require.GreaterOrEqual(t, EstimateTokens("你好，请问价格是多少？"), 7)
	require.Zero(t, EstimateTokens(""))
}

func TestFitDropsTheOldestTurns(t *testing.T) {
	r := conversation(6, strings.Repeat("a", 300)) // about 108 tokens per message
	fitted, err := Fit(r, 1000)
	require.NoError(t, err)
	require.Equal(t, 250, fitted.MaxTokens, "a quarter of a small window is kept for the answer")
	require.Equal(t, RoleUser, fitted.Messages[0].Role, "a conversation starts with a question")
	require.Less(t, len(fitted.Messages), len(r.Messages))
	require.Greater(t, len(fitted.Messages), 1, "what fits is kept")
	require.Equal(t, "And now?", fitted.Messages[len(fitted.Messages)-1].Content)
	require.Equal(t, r.System, fitted.System)
	require.Len(t, r.Messages, 13, "the original request is not changed")

	total := fitted.MaxTokens + EstimateTokens(fitted.System) + messageOverhead
	for _, message := range fitted.Messages {
		total += messageTokens(message)
	}
	require.LessOrEqual(t, total, 1000)
}

func TestFitLeavesARequestAloneThatFits(t *testing.T) {
	r := conversation(3, "short")
	for _, window := range []int{0, 128_000} {
		fitted, err := Fit(r, window)
		require.NoError(t, err)
		require.Equal(t, r, fitted)
	}
}

func TestFitRefusesWhatCanNeverFit(t *testing.T) {
	r := conversation(2, "short")
	r.System = strings.Repeat("a", 10_000)
	_, err := Fit(r, 1000)
	require.ErrorIs(t, err, ErrTooLong)
}

func TestCost(t *testing.T) {
	table := PriceTable{
		"openai/a": {Input: 2, CachedInput: 0.5, Output: 10},
		"openai/b": {Input: 2, Output: 10},
	}
	usage := Usage{PromptTokens: 1_000_000, CachedTokens: 400_000, CompletionTokens: 50_000, ThoughtTokens: 50_000}
	for _, test := range []struct {
		source Source
		want   float64
		known  bool
	}{
		{Source{ProviderOpenAI, "a"}, 1.2 + 0.2 + 1, true},
		{Source{ProviderOpenAI, "b"}, 2 + 1, true},
		{Source{ProviderOpenAI, "c"}, 0, false},
		{Source{ProviderOllama, "c"}, 0, true},
		{Source{ProviderMock, "c"}, 0, true},
	} {
		cost, known := table.Cost(test.source, usage)
		require.Equal(t, test.known, known, test.source)
		require.InDelta(t, test.want, cost, 1e-9, test.source)
	}
}
