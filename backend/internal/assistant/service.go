package assistant

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/health"
	"github.com/tanydotai/tanyai/backend/internal/metrics"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/tracing"
	"go.opentelemetry.io/otel/attribute"
)

// recordTimeout bounds writes that must finish after the visitor has left.
const recordTimeout = 5 * time.Second

// SettingsStore keeps the choices of the admin.
type SettingsStore interface {
	Load(ctx context.Context, key string, target any) (time.Time, error)
	Save(ctx context.Context, key string, value any) error
	Delete(ctx context.Context, key string) error
}

// CallRecorder keeps track of what the calls cost.
type CallRecorder interface {
	Record(ctx context.Context, call analytics.Call) error
}

// Service selects AI models. It reads the settings for every call, so a change
// applies at once on all API instances.
type Service struct {
	settings        SettingsStore
	calls           CallRecorder
	cfg             config.AIConfig
	personalization bool
}

// NewService constructs a Service.
func NewService(settings SettingsStore, calls CallRecorder, cfg config.Config) *Service {
	return &Service{
		settings:        settings,
		calls:           calls,
		cfg:             cfg.AI,
		personalization: cfg.EnablePersonalization,
	}
}

// Plan says how to answer a visitor.
type Plan struct {
	// Provider asks the selected model first and then the fallbacks.
	Provider ai.StreamProvider
	// Primary is the selected model.
	Primary ai.Source
	// ContextTokens is the size of its context window.
	ContextTokens int
	MaxTokens     int
	Temperature   *float64
	Effort        ai.Effort
}

// Plan reads the settings for the next answer. When they cannot be read, the
// environment variables decide: an answer is better than none.
func (s *Service) Plan(ctx context.Context) Plan {
	settings, _, err := s.load(ctx)
	if err != nil {
		slog.ErrorContext(ctx, "ai_settings_failed", "error", err)
		settings = defaultSettings(s.cfg)
	}
	chat := settings.Chat
	chain := &ai.Chain{FirstTextTimeout: s.cfg.FirstTextTimeout, Observe: s.observe(analytics.TaskChat)}
	if s.cfg.Providers[chat.Provider].Configured {
		chain.Candidates = append(chain.Candidates, Candidate(s.cfg, chat.Provider, chat.Model))
	}
	for _, name := range chat.fallbacks(s.cfg) {
		chain.Candidates = append(chain.Candidates, Candidate(s.cfg, name, s.cfg.Providers[name].ChatModel))
	}
	plan := Plan{
		Provider:      chain,
		Primary:       ai.Source{Provider: chat.Provider, Model: chat.Model},
		ContextTokens: s.cfg.Providers[chat.Provider].ContextTokens,
		MaxTokens:     chat.MaxTokens,
		Temperature:   chat.Temperature,
		Effort:        chat.Effort,
	}
	return plan
}

// Candidate connects to a chat model of a configured provider.
func Candidate(cfg config.AIConfig, name, model string) ai.Candidate {
	provider := cfg.Providers[name]
	return ai.Candidate{
		Source:        ai.Source{Provider: name, Model: model},
		Provider:      chatProvider(cfg, name, options(provider, model)),
		ContextTokens: provider.ContextTokens,
	}
}

func options(provider config.AIProvider, model string) ai.Options {
	return ai.Options{Key: provider.Key, Model: model, BaseURL: provider.BaseURL, ContextTokens: provider.ContextTokens}
}

func chatProvider(cfg config.AIConfig, name string, o ai.Options) ai.StreamProvider {
	switch name {
	case ai.ProviderGemini:
		return ai.NewGemini(o)
	case ai.ProviderOpenAI:
		return ai.NewOpenAI(o)
	case ai.ProviderAnthropic:
		return ai.NewAnthropic(o)
	case ai.ProviderOllama:
		return ai.NewOllama(o)
	case ai.ProviderLeapcell:
		return ai.Streaming(ai.NewLeapcell(o.Key, cfg.LeapcellProjectID, cfg.LeapcellTableID))
	default:
		return ai.Streaming(ai.NewMock())
	}
}

// EmbeddingModel implements embedding.Models.
func (s *Service) EmbeddingModel(ctx context.Context) (embedding.Model, error) {
	settings, _, err := s.load(ctx)
	if err != nil {
		return embedding.Model{}, err
	}
	name, model := settings.Embeddings.Provider, settings.Embeddings.Model
	result := embedding.Model{Provider: name, Name: model}
	provider := s.cfg.Providers[name]
	if !provider.Configured {
		return result, embedding.ErrProviderMissing
	}
	var embedder ai.Embedder
	switch name {
	case ai.ProviderGemini:
		embedder = ai.NewGeminiEmbedder(options(provider, model))
	case ai.ProviderOpenAI:
		embedder = ai.NewOpenAIEmbedder(options(provider, model))
	case ai.ProviderOllama:
		embedder = ai.NewOllamaEmbedder(options(provider, model))
	default:
		return result, embedding.ErrProviderMissing
	}
	observe := s.observe(analytics.TaskEmbedding)
	result.Embed = func(ctx context.Context, text string) ([]float32, error) {
		started := time.Now()
		embedded, err := embedder.Embed(ctx, text)
		observe(ctx, ai.Attempt{
			Source:   ai.Source{Provider: name, Model: model},
			Usage:    embedded.Usage,
			Duration: time.Since(started),
			Err:      err,
		})
		return embedded.Vector, err
	}
	return result, nil
}

// Check asks the selected provider whether it accepts the key and the model. It
// is free of charge.
func (s *Service) Check(ctx context.Context) error {
	settings, _, err := s.load(ctx)
	if err != nil {
		return err
	}
	name := settings.Chat.Provider
	if name == ai.ProviderMock {
		return nil
	}
	if provider := s.cfg.Providers[name]; !provider.Configured {
		return fmt.Errorf("%s is not set", provider.Setting)
	}
	if client, ok := Candidate(s.cfg, name, settings.Chat.Model).Provider.(*ai.Client); ok {
		return client.Check(ctx)
	}
	return health.ErrUnknown
}

// Test asks one model a question, without fallbacks.
func (s *Service) Test(ctx context.Context, chat ChatSettings, prompt string) (ai.Response, time.Duration, *float64, error) {
	var attempt ai.Attempt
	observe := s.observe(analytics.TaskTest)
	chain := &ai.Chain{
		Candidates: []ai.Candidate{Candidate(s.cfg, chat.Provider, chat.Model)},
		Observe: func(ctx context.Context, a ai.Attempt) {
			attempt = a
			observe(ctx, a)
		},
	}
	request := ai.UserRequest(prompt)
	request.MaxTokens, request.Temperature, request.Effort = chat.MaxTokens, chat.Temperature, chat.Effort
	resp, err := chain.Generate(ctx, request)
	return resp, attempt.Duration, s.cost(attempt), err
}

// Overview returns the settings in effect and the available providers.
func (s *Service) Overview(ctx context.Context) (Overview, error) {
	settings, updatedAt, err := s.load(ctx)
	if err != nil {
		return Overview{}, err
	}
	settings.Chat.Fallbacks = settings.Chat.fallbacks(s.cfg)
	overview := Overview{Settings: settings, UpdatedAt: updatedAt, Personalization: s.personalization}
	for _, name := range config.AIProviderNames {
		provider := s.cfg.Providers[name]
		overview.Providers = append(overview.Providers, ProviderInfo{
			Name:           name,
			Configured:     provider.Configured,
			Setting:        provider.Setting,
			ChatModel:      provider.ChatModel,
			EmbeddingModel: provider.EmbeddingModel,
		})
	}
	return overview, nil
}

func (s *Service) load(ctx context.Context) (Settings, *time.Time, error) {
	settings := defaultSettings(s.cfg)
	updatedAt, err := s.settings.Load(ctx, settingsKey, &settings)
	if errors.Is(err, repos.ErrNotFound) {
		return settings, nil, nil
	}
	return settings, &updatedAt, err
}

// observe logs a call and stores what it cost.
func (s *Service) observe(task analytics.Task) func(context.Context, ai.Attempt) {
	return func(ctx context.Context, attempt ai.Attempt) {
		status := analytics.CallOK
		level := slog.LevelInfo
		attributes := []any{
			"task", task,
			"provider", attempt.Source.Provider,
			"model", attempt.Source.Model,
			"latency_ms", attempt.Duration.Milliseconds(),
			"finish_reason", attempt.FinishReason,
			"prompt_tokens", attempt.Usage.PromptTokens,
			"completion_tokens", attempt.Usage.CompletionTokens,
			"thought_tokens", attempt.Usage.ThoughtTokens,
		}
		if attempt.Err != nil {
			status, level = analytics.CallError, slog.LevelWarn
			if errors.Is(attempt.Err, context.Canceled) {
				status, level = analytics.CallCancelled, slog.LevelInfo
			}
			attributes = append(attributes, "error", attempt.Err)
		}
		slog.Log(ctx, level, "ai_call", append(attributes, "status", status)...)
		cost := s.cost(attempt)
		metrics.AI(metrics.AICall{
			Task: string(task), Provider: attempt.Source.Provider, Model: attempt.Source.Model, Status: string(status),
			Duration: attempt.Duration, CostUSD: cost,
			Input: attempt.Usage.PromptTokens, CachedInput: attempt.Usage.CachedTokens,
			Output: attempt.Usage.CompletionTokens, Reasoning: attempt.Usage.ThoughtTokens,
		})
		tracing.Record(ctx, "ai "+string(task)+" "+attempt.Source.Provider, attempt.Duration, attempt.Err,
			attribute.String("gen_ai.provider.name", attempt.Source.Provider),
			attribute.String("gen_ai.request.model", attempt.Source.Model),
			attribute.Int("gen_ai.usage.input_tokens", attempt.Usage.PromptTokens),
			attribute.Int("gen_ai.usage.output_tokens", attempt.Usage.CompletionTokens+attempt.Usage.ThoughtTokens),
		)

		record, cancel := context.WithTimeout(context.WithoutCancel(ctx), recordTimeout)
		defer cancel()
		if err := s.calls.Record(record, analytics.Call{
			Task:    task,
			Source:  attempt.Source,
			Status:  status,
			Usage:   attempt.Usage,
			Latency: attempt.Duration,
			CostUSD: cost,
		}); err != nil {
			slog.ErrorContext(ctx, "ai_usage_failed", "error", err)
		}
	}
}

func (s *Service) cost(attempt ai.Attempt) *float64 {
	if cost, known := s.cfg.Prices.Cost(attempt.Source, attempt.Usage); known {
		return &cost
	}
	return nil
}
