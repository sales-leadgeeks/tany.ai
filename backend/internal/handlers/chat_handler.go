package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

const (
	// chatMaxOutputTokens caps the model output for every chat generation call.
	chatMaxOutputTokens = 2048
	chatTemperature     = 0.7
	// chatMemoryTurns is how many earlier turns are loaded; the prompt builder
	// keeps as many of them as fit.
	chatMemoryTurns = 6

	// recordTimeout bounds writes that must finish after the visitor has left.
	recordTimeout = 5 * time.Second

	chatApology = "Maaf, terjadi kendala saat memproses pesan. Silakan coba lagi."
)

// KnowledgeService defines the behaviour required from a knowledge base provider.
type KnowledgeService interface {
	Get(ctx context.Context) (kb.KnowledgeBase, string, bool, error)
	CacheTTL() time.Duration
}

type analyticsRecorder interface {
	RecordChat(ctx context.Context, input analytics.RecordChatInput) error
}

type personalizationProvider interface {
	Personalize(ctx context.Context, question string) (embedding.PersonalizationResult, error)
}

// ChatHandlerConfig lists the dependencies of ChatHandler. Knowledge and
// Provider are required; the rest switches a feature off when nil.
type ChatHandlerConfig struct {
	Knowledge    KnowledgeService
	Provider     ai.Provider
	ProviderName string
	ModelName    string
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
		return func() { <-h.slots }, true
	default:
		slog.Warn("chat_busy", "limit", cap(h.slots))
		c.Header("Retry-After", busyRetryAfter)
		httpapi.RespondError(c, http.StatusServiceUnavailable, httpapi.ErrorCodeInternal, "too many answers in progress", nil)
		return nil, false
	}
}

// ChatRequest represents the incoming chat payload.
type ChatRequest struct {
	Question string `json:"question" binding:"required,max=2000"` // prompt.MaxQuestionRunes
	ChatID   string `json:"chatId" binding:"omitempty,uuid"`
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
	base            kb.KnowledgeBase
	cacheHit        bool
	personalization embedding.PersonalizationResult
	request         ai.Request
	promptHash      string
	promptRunes     int
	started         time.Time
}

// outcome is how an exchange ended.
type outcome struct {
	answer string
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
	resp, err := h.cfg.Provider.Generate(ctx, ex.request)
	answer := strings.TrimSpace(resp.Text)
	if err == nil && answer == "" {
		err = errEmptyAnswer
	}
	if err != nil {
		answer = fallbackAnswer(ex)
	}
	h.finish(c, ex, outcome{answer: answer, err: err})

	c.JSON(http.StatusOK, ChatResponse{
		ChatID:   ex.chatID.String(),
		Answer:   answer,
		Model:    h.cfg.ModelName,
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
	text, err := h.stream(ctx, ex, func(part string) { send(streamEvent{Text: part}) })
	result := outcome{answer: text, streamed: true}
	switch {
	case c.Request.Context().Err() != nil:
		// The visitor left. Keep what they saw; there is nobody to answer.
		if text != "" {
			h.finish(c, ex, result)
		}
		return
	case err != nil && text != "":
		// Store only the apology: half an answer would confuse later turns.
		send(streamEvent{Text: "\n\n" + chatApology})
		result.answer, result.err = chatApology, err
	case err != nil:
		result.answer, result.err = fallbackAnswer(ex), err
		send(streamEvent{Text: result.answer})
	}
	send(streamEvent{Done: true, ChatID: ex.chatID.String(), Model: h.cfg.ModelName, Fallback: err != nil})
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

var errEmptyAnswer = errors.New("provider returned an empty answer")

// stream forwards text to emit and returns everything that was sent.
func (h *ChatHandler) stream(ctx context.Context, ex *exchange, emit func(string)) (string, error) {
	provider, ok := h.cfg.Provider.(ai.StreamProvider)
	if !ok {
		resp, err := h.cfg.Provider.Generate(ctx, ex.request)
		text := strings.TrimSpace(resp.Text)
		if err == nil && text == "" {
			err = errEmptyAnswer
		}
		if err != nil {
			return "", err
		}
		emit(text)
		return text, nil
	}

	chunks, err := provider.StreamGenerate(ctx, ex.request)
	if err != nil {
		return "", err
	}
	var text strings.Builder
	for {
		select {
		case <-ctx.Done():
			return text.String(), ctx.Err()
		case chunk, open := <-chunks:
			if chunk.Text != "" {
				text.WriteString(chunk.Text)
				emit(chunk.Text)
			}
			switch {
			case chunk.Err != nil:
				return text.String(), chunk.Err
			case chunk.Done:
				if chunk.FinishReason != "" && chunk.FinishReason != "STOP" {
					slog.Warn("chat_stream_finish_reason", "finish_reason", chunk.FinishReason, "chat_id", ex.chatID.String())
				}
				if strings.TrimSpace(text.String()) == "" {
					return "", errEmptyAnswer
				}
				return text.String(), nil
			case !open:
				return text.String(), ai.ErrStreamIncomplete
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
	ex := &exchange{question: payload.Question, started: time.Now()}
	// Validated above; empty means a new conversation.
	requested, _ := uuid.Parse(payload.ChatID)

	var err error
	if ex.base, _, ex.cacheHit, err = h.cfg.Knowledge.Get(ctx); err != nil {
		slog.Error("knowledge_base_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return nil, false
	}
	if err := h.openSession(ctx, ex, requested, VisitorOwner(c)); err != nil {
		slog.Error("chat_session_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to open chat session", nil)
		return nil, false
	}

	var history []prompt.Turn
	if ex.resumed && h.cfg.History != nil {
		rows, err := h.cfg.History.ListRecentByChat(ctx, ex.chatID, chatMemoryTurns)
		if err != nil {
			slog.Warn("chat_memory_failed", "error", err, "chat_id", ex.chatID.String())
		}
		for _, row := range rows {
			history = append(history, prompt.Turn{Question: row.UserInput, Answer: row.ResponseText})
		}
	}
	if h.cfg.Personalizer != nil {
		if ex.personalization, err = h.cfg.Personalizer.Personalize(ctx, ex.question); err != nil {
			slog.Warn("personalization_lookup_failed", "error", err)
			ex.personalization = embedding.PersonalizationResult{}
		}
	}

	ex.request = prompt.Build(prompt.Input{
		Knowledge:       ex.base,
		Question:        ex.question,
		Personalization: ex.personalization,
		History:         history,
	})
	ex.request.MaxTokens = chatMaxOutputTokens
	ex.request.Temperature = chatTemperature
	ex.promptHash, ex.promptRunes = fingerprint(ex.request)

	c.Set("kb_cache_hit", ex.cacheHit)
	c.Set("model", h.cfg.ModelName)
	c.Set("chat_id", ex.chatID.String())
	c.Set("prompt_length", ex.promptRunes)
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
		logger.Warn("chat_generation_failed", "error", result.err, "streamed", result.streamed)
	}
	if h.cfg.History != nil {
		if _, err := h.cfg.History.Create(ctx, models.ChatHistory{
			ChatID:    ex.chatID,
			UserInput: ex.question,
			Model:     h.cfg.ModelName,
			// Only the prompt's hash and size are kept, for diagnostics.
			PromptHash:   ex.promptHash,
			PromptLength: ex.promptRunes,
			ResponseText: result.answer,
			LatencyMS:    int(latency.Milliseconds()),
		}); err != nil {
			// The visitor already has the answer; losing the record must not
			// turn it into an error.
			logger.Error("chat_history_failed", "error", err)
		}
	}
	if h.cfg.Sessions != nil {
		if err := h.cfg.Sessions.Touch(ctx, ex.chatID); err != nil {
			logger.Warn("chat_session_touch_failed", "error", err)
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
		Provider:  h.cfg.ProviderName,
		Duration:  latency,
		Success:   result.err == nil,
		UserAgent: prompt.TruncateRunes(c.Request.UserAgent(), maxUserAgentRunes),
		ChatID:    ex.chatID,
		Metadata:  metadata,
	}); err != nil && !errors.Is(err, analytics.ErrAnalyticsDisabled) {
		logger.Warn("analytics_record_failed", "error", err)
	}
}

// fallbackAnswer is used when the provider produced no text at all.
func fallbackAnswer(ex *exchange) string {
	return "Asisten AI sedang tidak tersedia, jadi jawaban ini diambil langsung dari data yang ada.\n\n" +
		prompt.SummarizeForHuman(ex.question, ex.base)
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
		slog.Error("knowledge_base_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return
	}
	c.Set("kb_cache_hit", cacheHit)

	maxAge := int(h.cfg.Knowledge.CacheTTL().Seconds())
	if maxAge <= 0 {
		maxAge = 60
	}
	c.Header("Cache-Control", "public, max-age="+strconv.Itoa(maxAge))
	c.Header("ETag", etag)
	if cacheHit {
		c.Header("X-Cache", "HIT")
	} else {
		c.Header("X-Cache", "MISS")
	}
	if match := c.GetHeader("If-None-Match"); match != "" && match == etag {
		c.Status(http.StatusNotModified)
		return
	}
	c.JSON(http.StatusOK, data)
}
