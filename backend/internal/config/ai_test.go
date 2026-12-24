package config

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
)

func TestAIDefaults(t *testing.T) {
	setEnv(t, validEnv(nil))
	cfg, err := Load()
	require.NoError(t, err)

	require.Equal(t, ai.ProviderMock, cfg.AI.ChatProvider)
	require.Equal(t, 30*time.Second, cfg.AI.FirstTextTimeout)
	require.Len(t, cfg.AI.Providers, len(AIProviderNames))
	for _, name := range AIProviderNames {
		provider := cfg.AI.Providers[name]
		require.Equal(t, name == ai.ProviderMock, provider.Configured, name)
		require.NotEmpty(t, provider.ChatModel, name)
		require.Positive(t, provider.ContextTokens, name)
	}
}

func TestAIOverrides(t *testing.T) {
	setEnv(t, validEnv(map[string]string{
		"AI_PROVIDER":           "Gemini",
		"AI_MODEL":              "gemini-b",
		"GEMINI_MODEL":          "gemini-a",
		"GOOGLE_GENAI_API_KEY":  " google ",
		"OPENAI_API_KEY":        "openai",
		"OPENAI_BASE_URL":       "https://gateway.example/v1",
		"ANTHROPIC_MODEL":       "claude-a",
		"OLLAMA_BASE_URL":       "http://ollama:11434",
		"OLLAMA_CONTEXT_TOKENS": "32768",
		"EMBEDDING_PROVIDER":    "ollama",
		"EMBEDDING_MODEL":       "nomic-embed-text",
		"AI_FIRST_TEXT_TIMEOUT": "5s",
		"AI_PRICES":             `{"openai/gpt-6-luna":{"input":9,"output":90},"gemini/gemini-b":{"input":1,"output":2}}`,
	}))
	cfg, err := Load()
	require.NoError(t, err)

	providers := cfg.AI.Providers
	require.Equal(t, ai.ProviderGemini, cfg.AI.ChatProvider)
	require.Equal(t, "gemini-b", providers[ai.ProviderGemini].ChatModel, "AI_MODEL is for the selected provider")
	require.Equal(t, "google", providers[ai.ProviderGemini].Key)
	require.True(t, providers[ai.ProviderOpenAI].Configured)
	require.Equal(t, "gpt-6-luna", providers[ai.ProviderOpenAI].ChatModel)
	require.Equal(t, "https://gateway.example/v1", providers[ai.ProviderOpenAI].BaseURL)
	require.False(t, providers[ai.ProviderAnthropic].Configured, "a model name alone is not enough")
	require.Equal(t, "claude-a", providers[ai.ProviderAnthropic].ChatModel)
	require.True(t, providers[ai.ProviderOllama].Configured, "Ollama needs no key")
	require.Equal(t, 32768, providers[ai.ProviderOllama].ContextTokens)
	require.Equal(t, ai.ProviderOllama, cfg.AI.EmbeddingProvider)
	require.Equal(t, "nomic-embed-text", providers[ai.ProviderOllama].EmbeddingModel)
	require.Equal(t, "text-embedding-3-large", providers[ai.ProviderOpenAI].EmbeddingModel)
	require.Equal(t, 5*time.Second, cfg.AI.FirstTextTimeout)
	require.Equal(t, 90.0, cfg.AI.Prices["openai/gpt-6-luna"].Output)
	require.Equal(t, 2.0, cfg.AI.Prices["gemini/gemini-b"].Output)
	require.Contains(t, cfg.AI.Prices, "anthropic/claude-opus-5-6", "other prices are kept")
}
