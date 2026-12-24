package assistant

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// fakeCloud stands in for the APIs of OpenAI, Anthropic and Ollama.
type fakeCloud struct {
	// failing lists the providers that answer with an error.
	failing map[string]bool
	asked   []string
	models  []string
}

func (f *fakeCloud) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	provider, _, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
	var body struct {
		Model string `json:"model"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	f.asked, f.models = append(f.asked, provider), append(f.models, body.Model)
	if f.failing[provider] {
		w.WriteHeader(http.StatusTooManyRequests)
		fmt.Fprint(w, `{"error":{"message":"quota exceeded"}}`)
		return
	}
	switch {
	case strings.HasSuffix(r.URL.Path, "/embeddings"):
		fmt.Fprint(w, `{"data":[{"embedding":[1,0]}],"usage":{"total_tokens":3}}`)
	case provider == "openai":
		fmt.Fprint(w, `data: {"type":"response.output_text.delta","delta":"from openai"}`+"\n\n")
		fmt.Fprint(w, `data: {"type":"response.completed","response":{"usage":{"input_tokens":1000000,"output_tokens":200000}}}`+"\n\n")
	case provider == "anthropic":
		fmt.Fprint(w, `data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"from anthropic"}}`+"\n\n")
		fmt.Fprint(w, `data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":10,"output_tokens":5}}`+"\n\n")
	}
}

type fixture struct {
	db      *sqlx.DB
	cloud   *fakeCloud
	service *Service
	engine  *gin.Engine
}

// newFixture configures OpenAI and Anthropic but not Gemini and Ollama.
func newFixture(t *testing.T, change func(*config.Config)) *fixture {
	t.Helper()
	gin.SetMode(gin.TestMode)
	cloud := &fakeCloud{failing: map[string]bool{}}
	server := httptest.NewServer(cloud)
	t.Cleanup(server.Close)
	cfg := config.Config{AI: config.AIConfig{
		ChatProvider:      ai.ProviderOpenAI,
		EmbeddingProvider: ai.ProviderOpenAI,
		FirstTextTimeout:  time.Minute,
		Prices:            ai.PriceTable{"openai/gpt": {Input: 1, Output: 10}},
		Providers: map[string]config.AIProvider{
			ai.ProviderGemini:    {Setting: "GOOGLE_GENAI_API_KEY", ChatModel: "gemini", EmbeddingModel: "gemini-embedding", ContextTokens: 1000},
			ai.ProviderOpenAI:    {Setting: "OPENAI_API_KEY", Configured: true, Key: "top-secret", BaseURL: server.URL + "/openai", ChatModel: "gpt", EmbeddingModel: "embed", ContextTokens: 2000},
			ai.ProviderAnthropic: {Setting: "ANTHROPIC_API_KEY", Configured: true, Key: "top-secret", BaseURL: server.URL + "/anthropic", ChatModel: "claude", ContextTokens: 3000},
			ai.ProviderOllama:    {Setting: "OLLAMA_BASE_URL", ChatModel: "gemma", EmbeddingModel: "embeddinggemma", ContextTokens: 4000},
			ai.ProviderLeapcell:  {Setting: "LEAPCELL_API_KEY", ChatModel: "leapcell"},
			ai.ProviderMock:      {Configured: true, ChatModel: "mock"},
		},
	}}
	if change != nil {
		change(&cfg)
	}
	db := testdb.New(t)
	f := &fixture{db: db, cloud: cloud, service: NewService(repos.NewSettingsRepository(db), analytics.NewUsageStore(db), cfg)}
	handler := NewHandler(f.service)
	f.engine = gin.New()
	f.engine.Use(testdb.Tenant())
	f.engine.GET("/settings", handler.Get)
	f.engine.PUT("/settings", handler.Put)
	f.engine.DELETE("/settings", handler.Delete)
	f.engine.POST("/test", handler.Test)
	return f
}

func TestCheckAsksTheSelectedProvider(t *testing.T) {
	f := newFixture(t, nil)
	require.NoError(t, f.service.Check(testdb.Context(t)))
	require.Equal(t, []string{"openai"}, f.cloud.asked)
	f.cloud.failing["openai"] = true
	require.ErrorContains(t, f.service.Check(testdb.Context(t)), "429")

	missing := newFixture(t, func(cfg *config.Config) { cfg.AI.ChatProvider = ai.ProviderGemini })
	require.EqualError(t, missing.service.Check(testdb.Context(t)), "GOOGLE_GENAI_API_KEY is not set")
	mock := newFixture(t, func(cfg *config.Config) { cfg.AI.ChatProvider = ai.ProviderMock })
	require.NoError(t, mock.service.Check(testdb.Context(t)))
	require.Empty(t, mock.cloud.asked)
}

func (f *fixture) call(t *testing.T, method, path, body string) (int, string) {
	t.Helper()
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	recorder := httptest.NewRecorder()
	f.engine.ServeHTTP(recorder, request)
	require.NotContains(t, recorder.Body.String(), "top-secret")
	return recorder.Code, recorder.Body.String()
}

func (f *fixture) answer(t *testing.T) (ai.Response, error) {
	t.Helper()
	return f.service.Plan(testdb.Context(t)).Provider.Generate(testdb.Context(t), ai.UserRequest("Halo"))
}

func TestPlanFollowsTheEnvironmentThenTheAdmin(t *testing.T) {
	f := newFixture(t, nil)
	plan := f.service.Plan(testdb.Context(t))
	require.Equal(t, ai.Source{Provider: "openai", Model: "gpt"}, plan.Primary)
	require.Equal(t, 2000, plan.ContextTokens)
	require.Equal(t, defaultMaxTokens, plan.MaxTokens)
	require.Nil(t, plan.Temperature)

	code, body := f.call(t, http.MethodPut, "/settings", `{
		"chat":{"provider":"anthropic","model":" claude-new ","fallbacks":["openai"],"temperature":0.4,"maxTokens":1000,"effort":"low"},
		"embeddings":{"provider":"ollama","model":"embeddinggemma"}}`)
	require.Equal(t, http.StatusOK, code, body)

	plan = f.service.Plan(testdb.Context(t))
	require.Equal(t, ai.Source{Provider: "anthropic", Model: "claude-new"}, plan.Primary)
	require.Equal(t, 0.4, *plan.Temperature)
	require.Equal(t, ai.EffortLow, plan.Effort)
	require.Equal(t, 1000, plan.MaxTokens)
	resp, err := f.answer(t)
	require.NoError(t, err)
	require.Equal(t, "from anthropic", resp.Text)
	require.Equal(t, []string{"claude-new"}, f.cloud.models)

	code, _ = f.call(t, http.MethodDelete, "/settings", "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, "openai", f.service.Plan(testdb.Context(t)).Primary.Provider)
}

func TestTheNextConfiguredProviderTakesOver(t *testing.T) {
	f := newFixture(t, nil)
	f.cloud.failing["openai"] = true
	resp, err := f.answer(t)
	require.NoError(t, err)
	require.Equal(t, ai.Source{Provider: "anthropic", Model: "claude"}, resp.Source)
	require.Equal(t, []string{"openai", "anthropic"}, f.cloud.asked, "providers without a key are not asked")

	f.cloud.failing["anthropic"] = true
	_, err = f.answer(t)
	require.ErrorContains(t, err, "openai: openai request failed: status=429")
	require.ErrorContains(t, err, "anthropic: anthropic request failed: status=429")

	summary, err := analytics.NewUsageStore(f.db).Summary(testdb.Context(t), analytics.RangeFilter{})
	require.NoError(t, err)
	require.EqualValues(t, 4, summary.Totals.Calls)
	require.EqualValues(t, 3, summary.Totals.Failed)
}

func TestAnAdminCanSwitchFallbacksOff(t *testing.T) {
	f := newFixture(t, nil)
	f.cloud.failing["openai"] = true
	code, body := f.call(t, http.MethodPut, "/settings", `{"chat":{"provider":"openai","model":"gpt","fallbacks":[]}}`)
	require.Equal(t, http.StatusOK, code, body)
	_, err := f.answer(t)
	require.Error(t, err)
	require.Equal(t, []string{"openai"}, f.cloud.asked)
}

// A missing key must not turn into made-up answers for visitors.
func TestWithoutAnyProviderNobodyAnswers(t *testing.T) {
	f := newFixture(t, func(cfg *config.Config) {
		for _, name := range []string{ai.ProviderOpenAI, ai.ProviderAnthropic} {
			provider := cfg.AI.Providers[name]
			provider.Configured = false
			cfg.AI.Providers[name] = provider
		}
	})
	_, err := f.answer(t)
	require.ErrorIs(t, err, ai.ErrNoProvider)
	require.Equal(t, "openai", f.service.Plan(testdb.Context(t)).Primary.Provider)
	_, err = f.service.EmbeddingModel(testdb.Context(t))
	require.ErrorIs(t, err, embedding.ErrProviderMissing)
}

func TestTheMockAnswersOnlyWhenSelected(t *testing.T) {
	f := newFixture(t, func(cfg *config.Config) { cfg.AI.ChatProvider = ai.ProviderMock })
	resp, err := f.answer(t)
	require.NoError(t, err)
	require.Equal(t, "Mock response", resp.Text)
	require.Empty(t, f.cloud.asked)
}

func TestCallsAreRecordedWithTheirCost(t *testing.T) {
	f := newFixture(t, nil)
	_, err := f.answer(t)
	require.NoError(t, err)
	model, err := f.service.EmbeddingModel(testdb.Context(t))
	require.NoError(t, err)
	vector, err := model.Embed(testdb.Context(t), "Halo")
	require.NoError(t, err)
	require.Len(t, vector, ai.EmbeddingDimensions)

	summary, err := analytics.NewUsageStore(f.db).Summary(testdb.Context(t), analytics.RangeFilter{})
	require.NoError(t, err)
	require.Len(t, summary.Models, 2)
	chat, embeddings := summary.Models[0], summary.Models[1]
	require.Equal(t, analytics.TaskChat, chat.Task)
	require.InDelta(t, 3, chat.CostUSD, 1e-9, "a million tokens in for $1, 200,000 out for $2")
	require.Zero(t, chat.Unpriced)
	require.Equal(t, analytics.TaskEmbedding, embeddings.Task)
	require.EqualValues(t, 3, embeddings.PromptTokens)
	require.EqualValues(t, 1, embeddings.Unpriced, "an unknown price is not reported as free")
}

func TestAVisitorWhoLeavesIsNotAFailure(t *testing.T) {
	f := newFixture(t, nil)
	observe := f.service.observe(analytics.TaskChat)
	ctx, cancel := context.WithCancel(testdb.Context(t))
	cancel()
	observe(ctx, ai.Attempt{Source: ai.Source{Provider: "openai", Model: "gpt"}, Err: context.Canceled})
	var status string
	require.NoError(t, f.db.Get(&status, `SELECT status FROM ai_usage`), "recorded although the request is over")
	require.Equal(t, "cancelled", status)
}

func TestSettingsAreValidated(t *testing.T) {
	f := newFixture(t, nil)
	valid := `{"chat":{"provider":"openai","model":"gpt","fallbacks":["anthropic"],"temperature":1,"maxTokens":2048,"effort":"high"},"embeddings":{"provider":"openai","model":"embed"}}`
	code, body := f.call(t, http.MethodPut, "/settings", valid)
	require.Equal(t, http.StatusOK, code, body)

	for change, field := range map[[2]string]string{
		{`"provider":"openai","model":"gpt"`, `"provider":"gemini","model":"gemini"`}:     "chat.provider",
		{`"provider":"openai","model":"gpt"`, `"provider":"skynet","model":"gpt"`}:        "chat.provider",
		{`"model":"gpt"`, `"model":"../../secrets?x="`}:                                   "chat.model",
		{`"model":"gpt"`, `"model":" "`}:                                                  "chat.model",
		{`["anthropic"]`, `["openai"]`}:                                                   "chat.fallbacks",
		{`["anthropic"]`, `["anthropic","anthropic"]`}:                                    "chat.fallbacks",
		{`["anthropic"]`, `["mock"]`}:                                                     "chat.fallbacks",
		{`"temperature":1`, `"temperature":2.1`}:                                          "chat.temperature",
		{`"maxTokens":2048`, `"maxTokens":10`}:                                            "chat.maxTokens",
		{`"maxTokens":2048`, `"maxTokens":1000000`}:                                       "chat.maxTokens",
		{`"effort":"high"`, `"effort":"extreme"`}:                                         "chat.effort",
		{`"provider":"openai","model":"embed"`, `"provider":"anthropic","model":"embed"`}: "embeddings.provider",
		{`"model":"embed"`, `"model":""`}:                                                 "embeddings.model",
		{`"maxTokens":2048`, `"maxTokens":"many"`}:                                        "chat.maxTokens",
	} {
		code, body := f.call(t, http.MethodPut, "/settings", strings.Replace(valid, change[0], change[1], 1))
		require.Equal(t, http.StatusBadRequest, code, change[1])
		require.Contains(t, body, `"`+field+`"`, change[1])
	}
}

func TestOverviewNamesProvidersButNoKeys(t *testing.T) {
	f := newFixture(t, nil)
	code, body := f.call(t, http.MethodGet, "/settings", "")
	require.Equal(t, http.StatusOK, code)
	var response struct {
		Data Overview `json:"data"`
	}
	require.NoError(t, json.Unmarshal([]byte(body), &response))
	require.Nil(t, response.Data.UpdatedAt, "nothing saved yet")
	require.Equal(t, []string{"anthropic"}, response.Data.Settings.Chat.Fallbacks, "the fallbacks in effect")
	require.Len(t, response.Data.Providers, 6)
	require.Equal(t, ProviderInfo{Name: "gemini", Setting: "GOOGLE_GENAI_API_KEY", ChatModel: "gemini", EmbeddingModel: "gemini-embedding"}, response.Data.Providers[0])
	require.True(t, response.Data.Providers[1].Configured)
}

func TestTestAsksExactlyOneModel(t *testing.T) {
	f := newFixture(t, nil)
	ask := func(provider string) (int, string) {
		return f.call(t, http.MethodPost, "/test", `{"prompt":" Halo ","chat":{"provider":"`+provider+`","model":"gpt","maxTokens":500}}`)
	}
	code, body := ask("openai")
	require.Equal(t, http.StatusOK, code, body)
	var response struct {
		Data TestResult `json:"data"`
	}
	require.NoError(t, json.Unmarshal([]byte(body), &response))
	require.Equal(t, "from openai", response.Data.Answer)
	require.Equal(t, 200_000, response.Data.CompletionTokens)
	require.InDelta(t, 3, *response.Data.CostUSD, 1e-9)

	f.cloud.failing["openai"] = true
	code, body = ask("openai")
	require.Equal(t, http.StatusBadGateway, code)
	require.Contains(t, body, "quota exceeded", "an admin sees the provider's explanation")
	require.Equal(t, []string{"openai", "openai"}, f.cloud.asked, "a test must not hide a failure behind a fallback")

	code, _ = ask("gemini")
	require.Equal(t, http.StatusBadRequest, code)
	code, _ = f.call(t, http.MethodPost, "/test", `{"prompt":" ","chat":{"provider":"openai","model":"gpt","maxTokens":500}}`)
	require.Equal(t, http.StatusBadRequest, code)

	var task string
	require.NoError(t, f.db.Get(&task, `SELECT DISTINCT task FROM ai_usage`))
	require.Equal(t, "test", task)
}

type brokenSettings struct{ SettingsStore }

func (brokenSettings) Load(context.Context, string, any) (time.Time, error) {
	return time.Time{}, errors.New("database is down")
}

func TestPlanSurvivesUnreadableSettings(t *testing.T) {
	f := newFixture(t, nil)
	f.service.settings = brokenSettings{}
	require.Equal(t, "openai", f.service.Plan(testdb.Context(t)).Primary.Provider)
	code, _ := f.call(t, http.MethodGet, "/settings", "")
	require.Equal(t, http.StatusInternalServerError, code)
}
