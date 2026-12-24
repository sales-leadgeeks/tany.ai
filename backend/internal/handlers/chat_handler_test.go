package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/assistant"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

type stubKnowledge struct {
	base kb.KnowledgeBase
}

func (s *stubKnowledge) Get(ctx context.Context) (kb.KnowledgeBase, string, bool, error) {
	return s.base, "\"etag\"", false, nil
}

func (s *stubKnowledge) CacheTTL() time.Duration {
	return time.Minute
}

type historyRecorder struct {
	records []models.ChatHistory
}

func (h *historyRecorder) Create(ctx context.Context, history models.ChatHistory) (models.ChatHistory, error) {
	history.ID = models.ChatHistory{}.ID
	history.CreatedAt = time.Now()
	h.records = append(h.records, history)
	return history, nil
}

func (h *historyRecorder) ListRecentByChat(ctx context.Context, chatID uuid.UUID, limit int) ([]models.ChatHistory, error) {
	return nil, nil
}

var _ repos.ChatHistoryRepository = (*historyRecorder)(nil)

type stubProvider struct {
	response string
	err      error
}

func (s *stubProvider) Generate(context.Context, ai.Request) (ai.Response, error) {
	if s.err != nil {
		return ai.Response{}, s.err
	}
	return ai.Response{Text: s.response}, nil
}

type fixedPlan assistant.Plan

func (p fixedPlan) Plan(context.Context) assistant.Plan { return assistant.Plan(p) }

// planFor lets one provider answer everything.
func planFor(provider ai.Provider) fixedPlan {
	source := ai.Source{Provider: "stub", Model: "stub-model"}
	return fixedPlan{
		Provider:  &ai.Chain{Candidates: []ai.Candidate{{Source: source, Provider: ai.Streaming(provider)}}},
		Primary:   source,
		MaxTokens: 1000,
	}
}

type stubPersonalizer struct {
	result embedding.PersonalizationResult
	err    error
}

func (s *stubPersonalizer) Personalize(context.Context, string) (embedding.PersonalizationResult, error) {
	if s.err != nil {
		return embedding.PersonalizationResult{}, s.err
	}
	return s.result, nil
}

func TestHandleChatStoresHistory(t *testing.T) {
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{
		Profile:  kb.Profile{Name: "Tanya"},
		Services: []kb.Service{{Name: "Consulting"}},
		Projects: []kb.Project{{Title: "Featured", IsFeatured: true}},
	}}
	history := &historyRecorder{}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&stubProvider{response: "Jawaban AI"}), History: history})
	engine := gin.New()
	engine.POST("/chat", handler.HandleChat)

	req := httptest.NewRequest(http.MethodPost, "/chat", bytes.NewBufferString(`{"question":"Layanan apa saja?"}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	engine.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", res.Code)
	}

	if len(history.records) != 1 {
		t.Fatalf("expected history to be stored")
	}

	var payload ChatResponse
	if err := json.Unmarshal(res.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if payload.Answer != "Jawaban AI" {
		t.Fatalf("expected provider answer, got %q", payload.Answer)
	}
	if strings.Contains(res.Body.String(), "prompt") {
		t.Fatalf("response must not expose the internal prompt: %s", res.Body.String())
	}
	if history.records[0].Prompt != "" {
		t.Fatalf("internal prompt should not be persisted by default")
	}
	if payload.Model != "stub-model" {
		t.Fatalf("expected model to be propagated")
	}
}

func TestHandleChatFallsBackOnProviderError(t *testing.T) {
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{
		Profile:  kb.Profile{Name: "Tanya"},
		Services: []kb.Service{{Name: "Consulting"}},
		Projects: []kb.Project{{Title: "Featured", IsFeatured: true}},
	}}
	history := &historyRecorder{}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&stubProvider{err: errors.New("boom")}), History: history})
	engine := gin.New()
	engine.POST("/chat", handler.HandleChat)

	req := httptest.NewRequest(http.MethodPost, "/chat", bytes.NewBufferString(`{"question":"Layanan apa saja?"}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()

	engine.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", res.Code)
	}

	var payload ChatResponse
	if err := json.Unmarshal(res.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	// The visitor still gets a useful, grounded answer.
	if !payload.Fallback || !strings.Contains(payload.Answer, "Consulting") {
		t.Fatalf("expected a knowledge-base fallback answer, got %+v", payload)
	}
}

func TestHandleKnowledgeBaseSetsCachingHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{Profile: kb.Profile{Name: "Tanya"}}}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&stubProvider{response: "ok"})})
	engine := gin.New()
	engine.GET("/kb", handler.HandleKnowledgeBase)

	req := httptest.NewRequest(http.MethodGet, "/kb", nil)
	res := httptest.NewRecorder()
	engine.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", res.Code)
	}

	if etag := res.Header().Get("ETag"); etag == "" {
		t.Fatalf("expected ETag header to be set")
	}
	if cacheControl := res.Header().Get("Cache-Control"); cacheControl == "" {
		t.Fatalf("expected Cache-Control header to be set")
	}
}

func TestHandleChatAppendsPersonalization(t *testing.T) {
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{
		Profile:  kb.Profile{Name: "Tanya"},
		Services: []kb.Service{{Name: "Consulting"}},
	}}
	history := &historyRecorder{}
	personalizer := &stubPersonalizer{result: embedding.PersonalizationResult{
		Enabled:  true,
		Weight:   0.6,
		Provider: "openai",
		Snippets: []embedding.Snippet{{Kind: "profile", Score: 0.9, Content: "Persona profesional."}},
	}}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&stubProvider{response: "Jawaban AI"}), History: history, Personalizer: personalizer})
	engine := gin.New()
	engine.POST("/chat", handler.HandleChat)

	req := httptest.NewRequest(http.MethodPost, "/chat", bytes.NewBufferString(`{"question":"Siapa kamu?"}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	engine.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", res.Code)
	}
	var payload ChatResponse
	if err := json.Unmarshal(res.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if strings.Contains(res.Body.String(), "Instruksi personalisasi") {
		t.Fatalf("response must not expose personalization prompt content")
	}
	if history.records[0].Prompt != "" || history.records[0].PromptHash == "" {
		t.Fatalf("expected prompt content to be omitted while retaining its hash")
	}
}

func TestHandleChatRejectsOversizedUnicodeQuestion(t *testing.T) {
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{Profile: kb.Profile{Name: "Tanya"}}}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&stubProvider{response: "ok"})})
	engine := gin.New()
	engine.POST("/chat", handler.HandleChat)

	question := strings.Repeat("界", prompt.MaxQuestionRunes+1)
	req := httptest.NewRequest(http.MethodPost, "/chat", bytes.NewBufferString(`{"question":"`+question+`"}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	engine.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("expected oversized question to be rejected, got %d", res.Code)
	}
}

type streamStubProvider struct {
	chunks []ai.StreamChunk
}

func (s *streamStubProvider) Generate(context.Context, ai.Request) (ai.Response, error) {
	return ai.Response{}, errors.New("unexpected non-stream call")
}

func (s *streamStubProvider) StreamGenerate(context.Context, ai.Request) (<-chan ai.StreamChunk, error) {
	ch := make(chan ai.StreamChunk, len(s.chunks))
	for _, c := range s.chunks {
		ch <- c
	}
	close(ch)
	return ch, nil
}

func runChatStream(t *testing.T, chunks []ai.StreamChunk) ([]streamEvent, *historyRecorder) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{Profile: kb.Profile{Name: "Tanya"}, Services: []kb.Service{{Name: "Konsultasi"}}}}
	history := &historyRecorder{}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&streamStubProvider{chunks: chunks}), History: history})
	engine := gin.New()
	engine.POST("/chat/stream", handler.HandleChatStream)

	req := httptest.NewRequest(http.MethodPost, "/chat/stream", bytes.NewBufferString(`{"question":"Halo"}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	engine.ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", res.Code)
	}

	var events []streamEvent
	for _, line := range strings.Split(res.Body.String(), "\n") {
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		var ev streamEvent
		if err := json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &ev); err != nil {
			t.Fatalf("bad sse payload %q: %v", line, err)
		}
		events = append(events, ev)
	}
	if len(history.records) != 1 {
		t.Fatalf("expected 1 history record, got %d", len(history.records))
	}
	return events, history
}

const streamApology = "Maaf, terjadi kendala saat memproses pesan. Silakan coba lagi."

func TestHandleChatStreamStoresFullAnswer(t *testing.T) {
	events, history := runChatStream(t, []ai.StreamChunk{
		{Text: "Halo "},
		{Text: "dunia"},
		{Done: true, FinishReason: ai.FinishStop},
	})
	if got := history.records[0].ResponseText; got != "Halo dunia" {
		t.Fatalf("expected full answer, got %q", got)
	}
	if last := events[len(events)-1]; !last.Done {
		t.Fatalf("expected last event to be done, got %+v", last)
	}
}

func TestHandleChatStreamErrorStoresOnlyApology(t *testing.T) {
	events, history := runChatStream(t, []ai.StreamChunk{
		{Text: "Jawaban sebagian"},
		{Err: ai.ErrStreamIncomplete},
	})
	if got := history.records[0].ResponseText; got != streamApology {
		t.Fatalf("expected only apology stored, got %q", got)
	}
	if len(events) < 3 {
		t.Fatalf("expected partial, apology and done events, got %+v", events)
	}
	if !events[len(events)-1].Done {
		t.Fatalf("expected last event to be done")
	}
	apologyEvent := events[len(events)-2]
	if apologyEvent.Done || apologyEvent.Text != "\n\n"+streamApology {
		t.Fatalf("expected paragraph-prefixed apology, got %+v", apologyEvent)
	}
	if events[0].Text != "Jawaban sebagian" {
		t.Fatalf("expected partial text first, got %+v", events[0])
	}
}

func TestHandleChatStreamErrorWithoutTextFallsBackToTheKnowledgeBase(t *testing.T) {
	for name, chunks := range map[string][]ai.StreamChunk{
		"error":        {{Err: errors.New("boom")}},
		"empty answer": {{Done: true, FinishReason: "SAFETY"}},
		"no terminal":  {},
	} {
		t.Run(name, func(t *testing.T) {
			events, history := runChatStream(t, chunks)
			if !strings.Contains(events[0].Text, "Konsultasi") {
				t.Fatalf("expected grounded fallback, got %q", events[0].Text)
			}
			if history.records[0].ResponseText != events[0].Text {
				t.Fatalf("expected the shown answer to be stored")
			}
			if last := events[len(events)-1]; !last.Done || !last.Fallback || last.ChatID == "" {
				t.Fatalf("expected a final event marked as fallback, got %+v", last)
			}
		})
	}
}

// A provider that never answers must not hold the request after the visitor
// leaves, and what they already saw is kept.
func TestHandleChatStreamStopsWhenTheVisitorLeaves(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx, cancel := context.WithCancel(context.Background())
	history := &historyRecorder{}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: &stubKnowledge{}, Assistant: planFor(&hangingProvider{}), History: history})
	engine := gin.New()
	engine.POST("/chat/stream", handler.HandleChatStream)

	req := httptest.NewRequest(http.MethodPost, "/chat/stream", strings.NewReader(`{"question":"Halo"}`)).WithContext(ctx)
	engine.ServeHTTP(&leavingVisitor{httptest.NewRecorder(), cancel}, req)
	if len(history.records) != 1 || history.records[0].ResponseText != "Sebagian" {
		t.Fatalf("expected the partial answer to be stored, got %+v", history.records)
	}
}

// leavingVisitor closes the connection after the first text.
type leavingVisitor struct {
	*httptest.ResponseRecorder
	leave func()
}

func (v *leavingVisitor) Flush() {
	v.ResponseRecorder.Flush()
	v.leave()
}

type hangingProvider struct {
	stubProvider
}

func (p *hangingProvider) StreamGenerate(ctx context.Context, _ ai.Request) (<-chan ai.StreamChunk, error) {
	ch := make(chan ai.StreamChunk)
	go func() {
		ch <- ai.StreamChunk{Text: "Sebagian"}
		<-ctx.Done()
		close(ch)
	}()
	return ch, nil
}

type capturingProvider struct {
	request ai.Request
}

func (p *capturingProvider) Generate(_ context.Context, r ai.Request) (ai.Response, error) {
	p.request = r
	return ai.Response{Text: "ok"}, nil
}

// Regression: asked about all services, the assistant named 1 of 5, because the
// prompt carried only one of them.
func TestChatPromptContainsEveryActiveService(t *testing.T) {
	gin.SetMode(gin.TestMode)
	names := []string{"Website Development", "Landing Page Sprint", "AI Chatbot Integration", "Brand & UI Refresh", "Product Maintenance Retainer"}
	base := kb.KnowledgeBase{Profile: kb.Profile{Name: "Tanya", Title: "Engineer", Location: "Jakarta", Bio: strings.Repeat("bio ", 60)}}
	for i, name := range names {
		base.Services = append(base.Services, kb.Service{Name: name, Description: "Deskripsi " + name, PriceRange: []string{"IDR 5000000"}, Order: i})
	}
	for _, question := range []string{"Apa saja layanan Anda?", "Halo", "Berapa harganya?"} {
		provider := &capturingProvider{}
		handler := NewChatHandler(ChatHandlerConfig{Knowledge: &stubKnowledge{base: base}, Assistant: planFor(provider)})
		engine := gin.New()
		engine.POST("/chat", handler.HandleChat)
		req := httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader(`{"question":"`+question+`"}`))
		engine.ServeHTTP(httptest.NewRecorder(), req)
		for _, name := range names {
			if !strings.Contains(provider.request.System, name) {
				t.Errorf("%q: prompt is missing service %q", question, name)
			}
		}
	}
}

func TestHandleChatStreamMaxTokensKeepsAnswerAndWarns(t *testing.T) {
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(prev) })

	_, history := runChatStream(t, []ai.StreamChunk{
		{Text: "Terpotong"},
		{Done: true, FinishReason: ai.FinishLength},
	})
	if got := history.records[0].ResponseText; got != "Terpotong" {
		t.Fatalf("expected text kept, got %q", got)
	}
	if !strings.Contains(buf.String(), "chat_stream_finish_reason") || !strings.Contains(buf.String(), "length") {
		t.Fatalf("expected finish reason warning, got %q", buf.String())
	}
}

func TestHandleChatRefusesWhenTooManyAnswersAreInProgress(t *testing.T) {
	gin.SetMode(gin.TestMode)
	started, finish := make(chan struct{}), make(chan struct{})
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: &stubKnowledge{}, Assistant: planFor(blockingProvider{started, finish}), MaxConcurrent: 1})
	router := gin.New()
	router.POST("/chat", handler.HandleChat)
	ask := func() *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader(`{"question":"Halo"}`)))
		return rec
	}

	first := make(chan int)
	go func() { first <- ask().Code }()
	<-started
	busy := ask()
	require.Equal(t, http.StatusServiceUnavailable, busy.Code)
	require.NotEmpty(t, busy.Header().Get("Retry-After"))

	close(finish)
	require.Equal(t, http.StatusOK, <-first)
	go func() { <-started }()
	require.Equal(t, http.StatusOK, ask().Code, "the slot is free again")
}

type blockingProvider struct{ started, finish chan struct{} }

func (p blockingProvider) Generate(context.Context, ai.Request) (ai.Response, error) {
	p.started <- struct{}{}
	<-p.finish
	return ai.Response{Text: "Hai"}, nil
}

func TestHandleChatStreamAnswersWhenTheProviderTakesTooLong(t *testing.T) {
	gin.SetMode(gin.TestMode)
	knowledge := &stubKnowledge{base: kb.KnowledgeBase{Services: []kb.Service{{Name: "Audit"}}}}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: knowledge, Assistant: planFor(&silentProvider{}), AnswerTimeout: 20 * time.Millisecond})
	engine := gin.New()
	engine.POST("/chat/stream", handler.HandleChatStream)
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/chat/stream", strings.NewReader(`{"question":"Halo"}`)))
	require.Contains(t, rec.Body.String(), "Audit")
	require.Contains(t, rec.Body.String(), `"fallback":true`)
}

type silentProvider struct{ stubProvider }

func (*silentProvider) StreamGenerate(ctx context.Context, _ ai.Request) (<-chan ai.StreamChunk, error) {
	ch := make(chan ai.StreamChunk)
	go func() {
		<-ctx.Done()
		close(ch)
	}()
	return ch, nil
}

func TestChatAnalyticsLimitWhatTheClientSays(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := &analyticsStub{}
	handler := NewChatHandler(ChatHandlerConfig{Knowledge: &stubKnowledge{}, Assistant: planFor(&stubProvider{response: "Hai"}), Analytics: recorder})
	engine := gin.New()
	engine.POST("/chat", handler.HandleChat)
	for source, want := range map[string]string{"": "web", "widget": "widget", "<b>x</b>": "web", strings.Repeat("a", 33): "web"} {
		request := httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader(`{"question":"Halo"}`))
		request.Header.Set("X-Chat-Source", source)
		request.Header.Set("User-Agent", strings.Repeat("u", 1000))
		engine.ServeHTTP(httptest.NewRecorder(), request)
		require.Equal(t, want, recorder.last.Source)
		require.LessOrEqual(t, len(recorder.last.UserAgent), maxUserAgentRunes+len("…"))
	}
}

type analyticsStub struct{ last analytics.RecordChatInput }

func (s *analyticsStub) RecordChat(_ context.Context, input analytics.RecordChatInput) error {
	s.last = input
	return nil
}

func TestChatAnswersInTheLanguageOfThePage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	base := kb.KnowledgeBase{Profile: kb.Profile{Name: "Tanya"}, Services: []kb.Service{{Name: "Consulting"}}}
	ask := func(provider ai.Provider, body string) (int, ChatResponse) {
		handler := NewChatHandler(ChatHandlerConfig{Knowledge: &stubKnowledge{base: base}, Assistant: planFor(provider)})
		engine := gin.New()
		engine.POST("/chat", handler.HandleChat)
		res := httptest.NewRecorder()
		engine.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader(body)))
		var response ChatResponse
		_ = json.Unmarshal(res.Body.Bytes(), &response)
		return res.Code, response
	}

	provider := &capturingProvider{}
	code, _ := ask(provider, `{"question":"Hi","locale":"en"}`)
	require.Equal(t, http.StatusOK, code)
	require.Contains(t, provider.request.System, "You are the virtual assistant of Tanya")
	_, _ = ask(provider, `{"question":"Hai"}`)
	require.Contains(t, provider.request.System, "Anda adalah asisten virtual Tanya")

	_, response := ask(&stubProvider{err: errors.New("boom")}, `{"question":"Hi","locale":"en"}`)
	require.True(t, response.Fallback)
	require.Contains(t, response.Answer, "The AI assistant is not available right now")

	code, _ = ask(provider, `{"question":"Salut","locale":"fr"}`)
	require.Equal(t, http.StatusBadRequest, code)
}
