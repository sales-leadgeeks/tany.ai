// Package assistant decides which AI models do the work. It combines the choices
// an admin made in the panel with the providers that the server has keys for.
package assistant

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/config"
)

const (
	settingsKey = "ai"

	minMaxTokens     = 256
	maxMaxTokens     = 32_768
	defaultMaxTokens = 8192
	maxTemperature   = 2
)

// Settings are the choices an admin can make.
type Settings struct {
	Chat       ChatSettings      `json:"chat"`
	Embeddings EmbeddingSettings `json:"embeddings"`
}

// ChatSettings selects who answers visitors and how.
type ChatSettings struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
	// Fallbacks are asked in this order when the provider above fails. Nil means
	// every other configured provider, an empty list means none.
	Fallbacks []string `json:"fallbacks"`
	// Temperature is nil for the model's own default.
	Temperature *float64 `json:"temperature"`
	// MaxTokens limits the output, reasoning included.
	MaxTokens int       `json:"maxTokens"`
	Effort    ai.Effort `json:"effort"`
}

// EmbeddingSettings selects who computes the vectors for personalization.
type EmbeddingSettings struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

// ProviderInfo tells an admin what a provider can do. It never contains a key.
type ProviderInfo struct {
	Name       string `json:"name"`
	Configured bool   `json:"configured"`
	// Setting is the environment variable that makes the provider available.
	Setting string `json:"setting"`
	// The models are empty for what the provider cannot do.
	ChatModel      string `json:"chatModel"`
	EmbeddingModel string `json:"embeddingModel"`
}

// Overview is what the settings page shows.
type Overview struct {
	Settings  Settings       `json:"settings"`
	Providers []ProviderInfo `json:"providers"`
	// UpdatedAt is nil while the environment variables apply.
	UpdatedAt *time.Time `json:"updatedAt"`
	// Personalization is false when embeddings are not used at all.
	Personalization bool `json:"personalization"`
}

// modelPattern covers names such as "gpt-6-luna" and "hf.co/org/model:q4".
var modelPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$`)

var efforts = []ai.Effort{ai.EffortDefault, ai.EffortNone, ai.EffortLow, ai.EffortMedium, ai.EffortHigh}

func defaultSettings(cfg config.AIConfig) Settings {
	return Settings{
		Chat: ChatSettings{
			Provider:  cfg.ChatProvider,
			Model:     cfg.Providers[cfg.ChatProvider].ChatModel,
			MaxTokens: defaultMaxTokens,
		},
		Embeddings: EmbeddingSettings{
			Provider: cfg.EmbeddingProvider,
			Model:    cfg.Providers[cfg.EmbeddingProvider].EmbeddingModel,
		},
	}
}

// Normalize implements httpapi.Normalizer.
func (s *Settings) Normalize() {
	s.Chat.Model = strings.TrimSpace(s.Chat.Model)
	s.Embeddings.Model = strings.TrimSpace(s.Embeddings.Model)
}

// problems lists what is wrong, by field.
func (s Settings) problems(cfg config.AIConfig) map[string]string {
	fields := s.Chat.problems(cfg)
	embeddings := cfg.Providers[s.Embeddings.Provider]
	if embeddings.EmbeddingModel == "" {
		fields["embeddings.provider"] = "is invalid"
	}
	if !modelPattern.MatchString(s.Embeddings.Model) {
		fields["embeddings.model"] = "is invalid"
	}
	return fields
}

func (s ChatSettings) problems(cfg config.AIConfig) map[string]string {
	fields := map[string]string{}
	switch provider := cfg.Providers[s.Provider]; {
	case provider.ChatModel == "":
		fields["chat.provider"] = "is invalid"
	case !provider.Configured:
		fields["chat.provider"] = "is not configured"
	}
	if !modelPattern.MatchString(s.Model) {
		fields["chat.model"] = "is invalid"
	}
	for i, name := range s.Fallbacks {
		if cfg.Providers[name].ChatModel == "" || name == s.Provider || name == ai.ProviderMock || slices.Contains(s.Fallbacks[:i], name) {
			fields["chat.fallbacks"] = "is invalid"
		}
	}
	if t := s.Temperature; t != nil && (*t < 0 || *t > maxTemperature) {
		fields["chat.temperature"] = fmt.Sprintf("must be between 0 and %d", maxTemperature)
	}
	if s.MaxTokens < minMaxTokens || s.MaxTokens > maxMaxTokens {
		fields["chat.maxTokens"] = fmt.Sprintf("must be between %d and %d", minMaxTokens, maxMaxTokens)
	}
	if !slices.Contains(efforts, s.Effort) {
		fields["chat.effort"] = "is invalid"
	}
	return fields
}

// fallbacks returns the providers to ask after the selected one. The mock is
// never among them: visitors must not get a made-up answer.
func (s ChatSettings) fallbacks(cfg config.AIConfig) []string {
	names := s.Fallbacks
	if names == nil && s.Provider != ai.ProviderMock {
		names = config.AIProviderNames
	}
	usable := []string{}
	for _, name := range names {
		provider := cfg.Providers[name]
		if provider.Configured && provider.ChatModel != "" && name != s.Provider && name != ai.ProviderMock {
			usable = append(usable, name)
		}
	}
	return usable
}
