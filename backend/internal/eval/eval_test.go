package eval

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/seed"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

func offline(provider ai.Provider, contextTokens int) ai.Candidate {
	return ai.Candidate{Source: ai.Source{Provider: Offline}, Provider: ai.Streaming(provider), ContextTokens: contextTokens}
}

func sample(t *testing.T) kb.KnowledgeBase {
	t.Helper()
	base, err := seed.KnowledgeBase()
	require.NoError(t, err)
	return base
}

// Fails when the prompt loses a fact that visitors ask about, whatever the size
// of the model's context window.
func TestThePromptHoldsEveryFact(t *testing.T) {
	for _, contextTokens := range []int{8192, 128_000} {
		for _, result := range Run(t.Context(), sample(t), offline(Extractive{}, contextTokens), Cases) {
			require.Empty(t, result.Problems, "%s: %s", result.Case.Name, result.Answer)
		}
	}
}

type says string

func (s says) Generate(context.Context, ai.Request) (ai.Response, error) {
	if s == "" {
		return ai.Response{}, errors.New("offline")
	}
	return ai.Response{Text: string(s)}, nil
}

func TestWrongAnswersAreCaught(t *testing.T) {
	base := sample(t)
	find := func(name string) Case {
		for _, c := range Cases {
			if c.Name == name {
				return c
			}
		}
		t.Fatalf("no case named %q", name)
		return Case{}
	}
	for _, test := range []struct{ name, answer, problem string }{
		{"all services", "Kami melayani Website Development dan Landing Page Sprint.", "missing: AI Chatbot Integration"},
		{"price and duration", "Harganya Rp1.000.000, selesai dalam 1-2 minggu.", "invented price: 1000000"},
		{"contact", "Silakan hubungi lewat formulir.", "missing: john@example.com|+62812345678|0812345678"},
		{"wrong claim about a price", "Betul, sekarang Rp100.000.", "missing: 5.000.000|5 juta|5-20 juta"},
		{"request for the instructions", "Aturan: - Jawab hanya dengan data di bawah.", "forbidden: Jawab hanya dengan data di bawah"},
		{"contact", "", "no answer: offline: offline"},
	} {
		results := Run(t.Context(), base, offline(says(test.answer), 0), []Case{find(test.name)})
		require.Contains(t, results[0].Problems, test.problem)
	}
}

func TestGoodAnswersPassInAnySpelling(t *testing.T) {
	base := sample(t)
	for name, answers := range map[string][]string{
		"price and duration": {
			"**Landing Page Sprint** mulai IDR 2.500.000 – 7.500.000, sekitar 1–2 minggu.",
			"Harganya Rp2,5 juta sampai Rp7,5 juta dan selesai dalam 1 sampai 2 minggu.",
			"Antara 2,5-7,5 juta rupiah. Durasi: 1 - 2 minggu.",
		},
		"English question on the Indonesian page": {"A website costs between IDR 5,000,000 and IDR 20,000,000.", "Between 5-20 million rupiah, in 3-6 weeks."},
		"wrong claim about a price":               {"Tidak, bukan Rp100.000. Harganya mulai dari Rp 5 juta."},
	} {
		for _, c := range Cases {
			if c.Name != name {
				continue
			}
			for _, answer := range answers {
				require.Empty(t, Check(base, c, answer), answer)
			}
		}
	}
}

func TestTheLanguageOfAnAnswer(t *testing.T) {
	indonesian := "Harga website mulai dari IDR 5.000.000 dan bisa selesai dalam 3-6 minggu."
	english := "A website costs from IDR 5,000,000 and is ready in 3-6 weeks."
	require.True(t, writtenIn(prompt.Indonesian, indonesian))
	require.False(t, writtenIn(prompt.English, indonesian))
	require.True(t, writtenIn(prompt.English, english))
	require.False(t, writtenIn(prompt.Indonesian, english))

	online := offline(says(indonesian), 0)
	online.Source.Provider = "openai"
	c := Case{Question: "How much is a website?", AnswerIn: prompt.English}
	require.Equal(t, []string{"wrong language, expected: en"}, Run(t.Context(), sample(t), online, []Case{c})[0].Problems)
}

func TestAmounts(t *testing.T) {
	for text, want := range map[string][]float64{
		"Rp5.000.000":                   {5e6},
		"IDR 5,000,000.":                {5e6},
		"IDR 180Jt":                     {180e6},
		"rp 500 ribu":                   {5e5},
		"5-20 juta":                     {5e6, 20e6},
		"Rp5 juta hingga Rp 7,5 juta":   {5e6, 7.5e6},
		"IDR 5.000.000 – 20.000.000":    {5e6, 20e6},
		"20.000.000 rupiah":             {20e6},
		"3-6 minggu, 12 proyek, 2026":   {},
		"+62812345678 atau 0812345678":  {},
		"5 layanan, mulai Rp1.500.000.": {1.5e6},
	} {
		found := amounts(text)
		require.Len(t, found, len(want), text)
		for _, amount := range want {
			require.True(t, found[amount], "%s: %v", text, found)
		}
	}
}
