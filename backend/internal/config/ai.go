package config

import (
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/ai"
)

const (
	defaultFirstTextTimeout = 30 * time.Second
	// cloudContextTokens is below the context window of every current cloud model
	// and far above what this application sends.
	cloudContextTokens = 128_000
	// ollamaContextTokens needs memory on the machine that runs the model.
	ollamaContextTokens = 8192
)

// AIConfig lists the available AI providers. Which of them is used can be
// changed in the admin panel; the keys can only be set here.
type AIConfig struct {
	// ChatProvider and EmbeddingProvider apply until an admin chooses others.
	ChatProvider      string
	EmbeddingProvider string
	Providers         map[string]AIProvider
	// FirstTextTimeout is how long a provider may stay silent before the next
	// one is asked.
	FirstTextTimeout time.Duration
	Prices           ai.PriceTable
	// LeapcellProjectID and LeapcellTableID are needed besides the key.
	LeapcellProjectID string
	LeapcellTableID   string
}

// LoadAI reads only the AI settings, for tools that need nothing else.
func LoadAI() (AIConfig, error) {
	env := &envReader{}
	cfg := readAI(env)
	return cfg, env.err
}

// AIProvider holds the settings of one provider.
type AIProvider struct {
	// Setting is the variable that makes the provider available.
	Setting string
	// Configured is true when that variable is set.
	Configured bool
	Key        string
	BaseURL    string
	// ChatModel and EmbeddingModel are empty for what a provider cannot do.
	ChatModel      string
	EmbeddingModel string
	ContextTokens  int
}

// AIProviderNames lists the providers in the order in which they are offered
// and used as a fallback.
var AIProviderNames = []string{
	ai.ProviderGemini, ai.ProviderOpenAI, ai.ProviderAnthropic, ai.ProviderOllama, ai.ProviderLeapcell, ai.ProviderMock,
}

func readAI(env *envReader) AIConfig {
	cfg := AIConfig{
		ChatProvider:      ai.ProviderMock,
		EmbeddingProvider: ai.ProviderOpenAI,
		FirstTextTimeout:  defaultFirstTextTimeout,
		Prices:            ai.DefaultPrices(),
		LeapcellProjectID: secret("LEAPCELL_PROJECT_ID"),
		LeapcellTableID:   secret("LEAPCELL_TABLE_ID"),
		Providers: map[string]AIProvider{
			ai.ProviderGemini: {
				Setting: "GOOGLE_GENAI_API_KEY", Key: secret("GOOGLE_GENAI_API_KEY"), BaseURL: secret("GEMINI_BASE_URL"),
				ChatModel: getEnv("GEMINI_MODEL", "gemini-3.8-flash"), EmbeddingModel: "gemini-embedding-2",
				ContextTokens: cloudContextTokens,
			},
			ai.ProviderOpenAI: {
				Setting: "OPENAI_API_KEY", Key: secret("OPENAI_API_KEY"), BaseURL: secret("OPENAI_BASE_URL"),
				ChatModel: getEnv("OPENAI_MODEL", "gpt-6-luna"), EmbeddingModel: "text-embedding-3-large",
				ContextTokens: cloudContextTokens,
			},
			ai.ProviderAnthropic: {
				Setting: "ANTHROPIC_API_KEY", Key: secret("ANTHROPIC_API_KEY"), BaseURL: secret("ANTHROPIC_BASE_URL"),
				ChatModel:     getEnv("ANTHROPIC_MODEL", "claude-opus-5-6"),
				ContextTokens: cloudContextTokens,
			},
			ai.ProviderOllama: {
				// Ollama needs no key, so its address says that it is there.
				Setting: "OLLAMA_BASE_URL", Key: secret("OLLAMA_API_KEY"), BaseURL: secret("OLLAMA_BASE_URL"),
				ChatModel: getEnv("OLLAMA_MODEL", "gemma4"), EmbeddingModel: "embeddinggemma",
				ContextTokens: ollamaContextTokens,
			},
			ai.ProviderLeapcell: {
				Setting: "LEAPCELL_API_KEY", Key: secret("LEAPCELL_API_KEY"),
				ChatModel:     ai.ProviderLeapcell,
				ContextTokens: cloudContextTokens,
			},
			ai.ProviderMock: {ChatModel: ai.ProviderMock, ContextTokens: cloudContextTokens},
		},
	}
	env.duration("AI_FIRST_TEXT_TIMEOUT", &cfg.FirstTextTimeout)
	parse(env, "AI_PRICES", &cfg.Prices, func(raw string) (ai.PriceTable, error) {
		prices := ai.DefaultPrices()
		err := json.Unmarshal([]byte(raw), &prices)
		return prices, err
	})
	parse(env, "AI_PROVIDER", &cfg.ChatProvider, knownProvider(cfg, func(p AIProvider) string { return p.ChatModel }))
	parse(env, "EMBEDDING_PROVIDER", &cfg.EmbeddingProvider, knownProvider(cfg, func(p AIProvider) string { return p.EmbeddingModel }))

	for name, provider := range cfg.Providers {
		provider.Configured = provider.Setting == "" || secret(provider.Setting) != ""
		switch name {
		case ai.ProviderOllama:
			env.positiveInt("OLLAMA_CONTEXT_TOKENS", &provider.ContextTokens)
		}
		if name == cfg.ChatProvider {
			env.str("AI_MODEL", &provider.ChatModel)
		}
		if name == cfg.EmbeddingProvider {
			env.str("EMBEDDING_MODEL", &provider.EmbeddingModel)
		}
		cfg.Providers[name] = provider
	}
	return cfg
}

// knownProvider accepts the name of a provider that can do the task.
func knownProvider(cfg AIConfig, model func(AIProvider) string) func(string) (string, error) {
	return func(raw string) (string, error) {
		name := strings.ToLower(raw)
		if model(cfg.Providers[name]) != "" {
			return name, nil
		}
		names := slices.DeleteFunc(slices.Sorted(maps.Keys(cfg.Providers)), func(name string) bool {
			return model(cfg.Providers[name]) == ""
		})
		return "", fmt.Errorf("unknown provider %q; use one of %s", raw, strings.Join(names, ", "))
	}
}

func secret(name string) string { return strings.TrimSpace(os.Getenv(name)) }
