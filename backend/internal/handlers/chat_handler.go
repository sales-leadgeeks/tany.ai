package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/assistant"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/metrics"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

const (
	// chatMemoryTurns is how many earlier turns are loaded; the prompt builder
	// keeps as many of them as fit.
	chatMemoryTurns = 6

	// recordTimeout bounds writes that must finish after the visitor has left.
	recordTimeout = 5 * time.Second
)

// KnowledgeService defines the behaviour required from a knowledge base provider.
type KnowledgeService interface {
	Get(ctx context.Context) (kb.KnowledgeBase, string, bool, error)
	CacheTTL() time.Duration
}

type analyticsRecorder interface {
	RecordChat(ctx context.Context, input analytics.RecordChatInput) error
}

// answerPlanner selects the AI models that answer a question.
type answerPlanner interface {
	Plan(ctx context.Context) assistant.Plan
}

type personalizationProvider interface {
	Personalize(ctx context.Context, question string) (embedding.PersonalizationResult, error)
}

// ChatHandlerConfig lists the dependencies of ChatHandler. Knowledge and
// Assistant are required; the rest switches a feature off when nil.
type ChatHandlerConfig struct {
	Knowledge    KnowledgeService
	Assistant    answerPlanner
	History      repos.ChatHistoryRepository
	Sessions     repos.SessionRepository
	Analytics    analyticsRecorder
	Personalizer personalizationProvider
	// MaxConcurrent bounds the answers being generated at one time. Each one
	// holds a connection to the provider and memory for minutes.
	MaxConcurrent int
	// AnswerTimeout is how long the provider may take before the visitor gets an
	// answer from the knowledge base instead.
	AnswerTimeout time.Duration
}

const (
	defaultMaxConcurrent = 50
	maxUserAgentRunes    = 256
	defaultAnswerTimeout = 90 * time.Second
	busyRetryAfter       = "5"
)

// ChatHandler exposes HTTP handlers for chat and knowledge base endpoints.
type ChatHandler struct {
	cfg ChatHandlerConfig
	// slots holds one entry per answer being generated.
	slots chan struct{}
}

// NewChatHandler constructs a ChatHandler.
func NewChatHandler(cfg ChatHandlerConfig) *ChatHandler {
	if cfg.MaxConcurrent <= 0 {
		cfg.MaxConcurrent = defaultMaxConcurrent
	}
	if cfg.AnswerTimeout <= 0 {
		cfg.AnswerTimeout = defaultAnswerTimeout
	}
	return &ChatHandler{cfg: cfg, slots: make(chan struct{}, cfg.MaxConcurrent)}
}

// occupy reserves a slot for one answer. Refusing at once is better than a queue:
// the visitor sees what is going on and the server stays responsive.
func (h *ChatHandler) occupy(c *gin.Context) (release func(), ok bool) {
	select {
	case h.slots <- struct{}{}:
		done := metrics.ChatStarted()
		return func() { <-h.slots; done() }, true
	default:
		slog.WarnContext(c.Request.Context(), "chat_busy", "limit", cap(h.slots))
		metrics.Chat(metrics.ChatRefused)
		c.Header("Retry-After", busyRetryAfter)
		httpapi.RespondError(c, http.StatusServiceUnavailable, httpapi.ErrorCodeInternal, "too many answers in progress", nil)
		return nil, false
	}
}

// ChatRequest represents the incoming chat payload.
type ChatRequest struct {
	Question string `json:"question" binding:"required,max=2000"` // prompt.MaxQuestionRunes
	ChatID   string `json:"chatId" binding:"omitempty,uuid"`
	// Locale is the language of the page the question was asked on.
	Locale prompt.Language `json:"locale" binding:"omitempty,oneof=id en"`
}

// Normalize implements httpapi.Normalizer.
func (r *ChatRequest) Normalize() { r.Question = strings.TrimSpace(r.Question) }

// ChatResponse contains the assistant reply and metadata returned to clients.
type ChatResponse struct {
	ChatID string `json:"chatId"`
	Answer string `json:"answer"`
	Model  string `json:"model"`
	// Fallback is true when the AI provider failed and the answer was built from
	// the knowledge base alone. Clients can offer a retry.
	Fallback bool `json:"fallback"`
}

// streamEvent is the JSON payload of one Server-Sent Event.
type streamEvent struct {
	Text     string `json:"text"`
	Done     bool   `json:"done"`
	ChatID   string `json:"chatId,omitempty"`
	Model    string `json:"model,omitempty"`
	Fallback bool   `json:"fallback,omitempty"`
}

// exchange is one question on its way to an answer.
type exchange struct {
	chatID          uuid.UUID
	resumed         bool
	question        string
	language        prompt.Language
	base            kb.KnowledgeBase
	cacheHit        bool
	personalization embedding.PersonalizationResult
	plan            assistant.Plan
	request         ai.Request
	promptHash      string
	promptRunes     int
	started         time.Time
}

// outcome is how an exchange ended.
type outcome struct {
	answer string
	// source is the model that answered, or the selected one when none did.
	source ai.Source
	// err is a provider failure. A visitor who leaves early is not one.
	err      error
	streamed bool
}

// HandleChat answers a question with a single JSON response.
func (h *ChatHandler) HandleChat(c *gin.Context) {
	release, ok := h.occupy(c)
	if !ok {
		return
	}
	defer release()
	ex, ok := h.begin(c)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), h.cfg.AnswerTimeout)
	defer cancel()
	resp, err := ex.plan.Provider.Generate(ctx, ex.request)
	result := outcome{answer: resp.Text, source: ex.sourceOr(resp.Source), err: err}
	switch {
	case err == nil:
		metrics.Chat(metrics.ChatAnswered)
	case c.Request.Context().Err() != nil:
		metrics.Chat(metrics.ChatAbandoned)
		result.answer = fallbackAnswer(ex)
	default:
		metrics.Chat(metrics.ChatFallback)
		result.answer = fallbackAnswer(ex)
	}
	h.finish(c, ex, result)

	c.JSON(http.StatusOK, ChatResponse{
		ChatID:   ex.chatID.String(),
		Answer:   result.answer,
		Model:    result.source.Model,
		Fallback: err != nil,
	})
}

// HandleChatStream answers a question with Server-Sent Events.
func (h *ChatHandler) HandleChatStream(c *gin.Context) {
	release, ok := h.occupy(c)
	if !ok {
		return
	}
	defer release()
	ex, ok := h.begin(c)
	if !ok {
		return
	}

	header := c.Writer.Header()
	header.Set("Content-Type", "text/event-stream")
	header.Set("Cache-Control", "no-cache, no-transform")
	header.Set("Connection", "keep-alive")
	// Reverse proxies such as nginx would otherwise hold the stream back.
	header.Set("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)

	send := func(event streamEvent) {
		payload, _ := json.Marshal(event)
		_, _ = c.Writer.WriteString("data: " + string(payload) + "\n\n")
		c.Writer.Flush()
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), h.cfg.AnswerTimeout)
	defer cancel()
	text, source, err := h.stream(ctx, ex, func(part string) { send(streamEvent{Text: part}) })
	result := outcome{answer: text, source: ex.sourceOr(source), streamed: true}
	switch {
	case c.Request.Context().Err() != nil:
		// The visitor left. Keep what they saw; there is nobody to answer.
		metrics.Chat(metrics.ChatAbandoned)
		if text != "" {
			h.finish(c, ex, result)
		}
		return
	case err != nil && text != "":
		// Store only the apology: half an answer would confuse later turns.
		metrics.Chat(metrics.ChatInterrupted)
		apology := prompt.Interrupted(ex.language)
		send(streamEvent{Text: "\n\n" + apology})
		result.answer, result.err = apology, err
	case err != nil:
		metrics.Chat(metrics.ChatFallback)
		result.answer, result.err = fallbackAnswer(ex), err
		send(streamEvent{Text: result.answer})
	default:
		metrics.Chat(metrics.ChatAnswered)
	}
	send(streamEvent{Done: true, ChatID: ex.chatID.String(), Model: result.source.Model, Fallback: err != nil})
	h.finish(c, ex, result)
}

// chatSourcePattern limits what a visitor can put into the analytics.
var chatSourcePattern = regexp.MustCompile(`^[a-z0-9_-]{1,32}$`)

// chatSource names the client that asked, e.g. an embedded widget.
func chatSource(c *gin.Context) string {
	if source := c.GetHeader("X-Chat-Source"); chatSourcePattern.MatchString(source) {
		return source
	}
	return "web"
}

// sourceOr returns the model that answered. A provider that never replied has
// none, so the selected model stands in for it.
func (ex *exchange) sourceOr(source ai.Source) ai.Source {
	if source.Provider == "" {
		return ex.plan.Primary
	}
	return source
}

// stream forwards text to emit and returns everything that was sent.
func (h *ChatHandler) stream(ctx context.Context, ex *exchange, emit func(string)) (string, ai.Source, error) {
	chunks, err := ex.plan.Provider.StreamGenerate(ctx, ex.request)
	if err != nil {
		return "", ai.Source{}, err
	}
	var text strings.Builder
	for {
		select {
		case <-ctx.Done():
			return text.String(), ai.Source{}, ctx.Err()
		case chunk, open := <-chunks:
			if chunk.Text != "" {
				text.WriteString(chunk.Text)
				emit(chunk.Text)
			}
			switch {
			case chunk.Err != nil:
				return text.String(), chunk.Source, chunk.Err
			case chunk.Done:
				if chunk.FinishReason != ai.FinishStop {
					slog.WarnContext(ctx, "chat_stream_finish_reason", "finish_reason", chunk.FinishReason, "chat_id", ex.chatID.String())
				}
				if strings.TrimSpace(text.String()) == "" {
					return "", chunk.Source, ai.ErrEmptyAnswer
				}
				return text.String(), chunk.Source, nil
			case !open:
				return text.String(), ai.Source{}, ai.ErrStreamIncomplete
			}
		}
	}
}

// begin validates the request and gathers everything needed to answer it. On
// failure it has already written the error response.
func (h *ChatHandler) begin(c *gin.Context) (*exchange, bool) {
	ctx := c.Request.Context()
	var payload ChatRequest
	if !httpapi.BindJSON(c, &payload) {
		return nil, false
	}
	ex := &exchange{question: payload.Question, language: payload.Locale, started: time.Now()}
	// Validated above; empty means a new conversation.
	requested, _ := uuid.Parse(payload.ChatID)

	var err error
	if ex.base, _, ex.cacheHit, err = h.cfg.Knowledge.Get(ctx); err != nil {
		slog.ErrorContext(ctx, "knowledge_base_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return nil, false
	}
	if err := h.openSession(ctx, ex, requested, VisitorOwner(c)); err != nil {
		slog.ErrorContext(ctx, "chat_session_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to open chat session", nil)
		return nil, false
	}

	var history []prompt.Turn
	if ex.resumed && h.cfg.History != nil {
		rows, err := h.cfg.History.ListRecentByChat(ctx, ex.chatID, chatMemoryTurns)
		if err != nil {
			slog.WarnContext(ctx, "chat_memory_failed", "error", err, "chat_id", ex.chatID.String())
		}
		for _, row := range rows {
			history = append(history, prompt.Turn{Question: row.UserInput, Answer: row.ResponseText})
		}
	}
	if h.cfg.Personalizer != nil {
		if ex.personalization, err = h.cfg.Personalizer.Personalize(ctx, ex.question); err != nil {
			slog.WarnContext(ctx, "personalization_lookup_failed", "error", err)
			ex.personalization = embedding.PersonalizationResult{}
		}
	}

	ex.plan = h.cfg.Assistant.Plan(ctx)
	ex.request = prompt.Build(prompt.Input{
		Knowledge:       ex.base,
		Question:        ex.question,
		Language:        ex.language,
		Personalization: ex.personalization,
		History:         history,
		ContextTokens:   ex.plan.ContextTokens,
		MaxTokens:       ex.plan.MaxTokens,
	})
	ex.request.Temperature, ex.request.Effort = ex.plan.Temperature, ex.plan.Effort
	ex.promptHash, ex.promptRunes = fingerprint(ex.request)

	middleware.AddLogAttrs(c,
		slog.Bool("cache_hit", ex.cacheHit),
		slog.String("chat_id", ex.chatID.String()),
		slog.Int("prompt_length", ex.promptRunes),
	)
	return ex, true
}

// openSession resumes the requested conversation when it belongs to the caller.
// Otherwise (expired, deleted or someone else's) it silently starts a new one,
// and the response carries the new ID.
func (h *ChatHandler) openSession(ctx context.Context, ex *exchange, requested uuid.UUID, owner string) error {
	if h.cfg.Sessions == nil {
		ex.chatID, ex.resumed = requested, requested != uuid.Nil
		if !ex.resumed {
			ex.chatID = uuid.New()
		}
		return nil
	}
	if requested != uuid.Nil {
		switch _, err := h.cfg.Sessions.Open(ctx, requested, owner); {
		case err == nil:
			ex.chatID, ex.resumed = requested, true
			return nil
		case !errors.Is(err, repos.ErrNotFound):
			return err
		}
	}
	session, err := h.cfg.Sessions.Create(ctx, models.ChatSession{
		Title:     prompt.TruncateRunes(strings.Join(strings.Fields(ex.question), " "), autoSessionTitleRunes),
		OwnerHash: owner,
	})
	ex.chatID = session.ID
	return err
}

// finish stores the exchange. It runs on a detached context because the visitor
// may already have closed the connection.
func (h *ChatHandler) finish(c *gin.Context, ex *exchange, result outcome) {
	latency := time.Since(ex.started)
	ctx, cancel := context.WithTimeout(context.WithoutCancel(c.Request.Context()), recordTimeout)
	defer cancel()
	logger := slog.With("chat_id", ex.chatID.String())

	if result.err != nil {
		logger.WarnContext(ctx, "chat_generation_failed", "error", result.err, "streamed", result.streamed)
	}
	if h.cfg.History != nil {
		if _, err := h.cfg.History.Create(ctx, models.ChatHistory{
			ChatID:    ex.chatID,
			UserInput: ex.question,
			Model:     result.source.Model,
			// Only the prompt's hash and size are kept, for diagnostics.
			PromptHash:   ex.promptHash,
			PromptLength: ex.promptRunes,
			ResponseText: result.answer,
			LatencyMS:    int(latency.Milliseconds()),
		}); err != nil {
			// The visitor already has the answer; losing the record must not
			// turn it into an error.
			logger.ErrorContext(ctx, "chat_history_failed", "error", err)
		}
	}
	if h.cfg.Sessions != nil {
		if err := h.cfg.Sessions.Touch(ctx, ex.chatID); err != nil {
			logger.WarnContext(ctx, "chat_session_touch_failed", "error", err)
		}
	}
	if h.cfg.Analytics == nil {
		return
	}
	metadata := models.JSONB{
		"cache_hit":       ex.cacheHit,
		"question_length": utf8.RuneCountInString(ex.question),
		"streamed":        result.streamed,
		"resumed":         ex.resumed,
	}
	if ex.personalization.Enabled {
		metadata["personalization_weight"] = ex.personalization.Weight
		metadata["personalization_snippets"] = len(ex.personalization.Snippets)
		metadata["personalization_provider"] = ex.personalization.Provider
	}
	if err := h.cfg.Analytics.RecordChat(ctx, analytics.RecordChatInput{
		Timestamp: time.Now(),
		Source:    chatSource(c),
		Provider:  result.source.Provider,
		Duration:  latency,
		Success:   result.err == nil,
		UserAgent: prompt.TruncateRunes(c.Request.UserAgent(), maxUserAgentRunes),
		ChatID:    ex.chatID,
		Metadata:  metadata,
	}); err != nil && !errors.Is(err, analytics.ErrAnalyticsDisabled) {
		logger.WarnContext(ctx, "analytics_record_failed", "error", err)
	}
}

// fallbackAnswer is used when no provider produced any text.
func fallbackAnswer(ex *exchange) string {
	return prompt.AnswerWithoutAI(ex.question, ex.base, ex.language)
}

func fingerprint(request ai.Request) (hash string, runes int) {
	digest := sha256.New()
	write := func(text string) {
		digest.Write([]byte(text))
		digest.Write([]byte{0})
		runes += utf8.RuneCountInString(text)
	}
	write(request.System)
	for _, message := range request.Messages {
		write(message.Content)
	}
	return hex.EncodeToString(digest.Sum(nil)), runes
}

// HandleKnowledgeBase exposes the aggregated knowledge base with caching headers.
func (h *ChatHandler) HandleKnowledgeBase(c *gin.Context) {
	data, etag, cacheHit, err := h.cfg.Knowledge.Get(c.Request.Context())
	if err != nil {
		slog.ErrorContext(c.Request.Context(), "knowledge_base_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return
	}
	middleware.AddLogAttrs(c, slog.Bool("cache_hit", cacheHit))

	// After max-age a CDN may answer once more with the old version while it asks
	// for the new one, and keep the site alive for a day when the API is down.
	c.Header("Cache-Control", fmt.Sprintf("public, max-age=%d, stale-while-revalidate=300, stale-if-error=86400", max(int(h.cfg.Knowledge.CacheTTL().Seconds()), 1)))
	c.Header("ETag", etag)
	c.Header("X-Cache", map[bool]string{true: "HIT", false: "MISS"}[cacheHit])
	if httpapi.NotModified(c, etag) {
		c.Status(http.StatusNotModified)
		return
	}
	c.JSON(http.StatusOK, data)
}
