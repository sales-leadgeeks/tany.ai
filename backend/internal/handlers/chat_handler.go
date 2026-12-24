package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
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

// KnowledgeService defines the behaviour required from a knowledge base provider.
type KnowledgeService interface {
	Get(ctx context.Context) (kb.KnowledgeBase, string, bool, error)
	CacheTTL() time.Duration
}

type analyticsRecorder interface {
	RecordChat(ctx context.Context, input analytics.RecordChatInput) error
}

// ChatHandler exposes HTTP handlers for chat and knowledge base endpoints.
// chatMaxOutputTokens caps the model output for every chat generation call.
const chatMaxOutputTokens = 2048

type ChatHandler struct {
	knowledge    KnowledgeService
	history      repos.ChatHistoryRepository
	modelName    string
	provider     ai.Provider
	providerName string
	analytics    analyticsRecorder
	personalizer personalizationProvider
	sessions     repos.SessionRepository
	maxTurns     int
}

type personalizationProvider interface {
	Personalize(ctx context.Context, question string) (embedding.PersonalizationResult, error)
}

// ChatRequest represents the incoming chat payload.
type ChatRequest struct {
	Question string `json:"question" binding:"required"`
	ChatID   string `json:"chatId"`
}

const maxChatBodyBytes int64 = 64 << 10

// ChatResponse contains the assistant reply and metadata returned to clients.
type ChatResponse struct {
	ChatID string `json:"chatId"`
	Answer string `json:"answer"`
	Model  string `json:"model"`
}

// NewChatHandler constructs a ChatHandler with the provided dependencies.
func NewChatHandler(knowledge KnowledgeService, history repos.ChatHistoryRepository, modelName string, provider ai.Provider, providerName string, analytics analyticsRecorder, personalizer personalizationProvider, sessions repos.SessionRepository) *ChatHandler {
	return &ChatHandler{
		knowledge:    knowledge,
		history:      history,
		modelName:    modelName,
		provider:     provider,
		providerName: providerName,
		analytics:    analytics,
		personalizer: personalizer,
		sessions:     sessions,
		maxTurns:     6,
	}
}

// HandleChat processes the chat question and stores the interaction history.
func (h *ChatHandler) HandleChat(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxChatBodyBytes)
	var payload ChatRequest
	if err := c.ShouldBindJSON(&payload); err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid chat request", nil)
		return
	}
	payload.Question = strings.TrimSpace(payload.Question)
	if payload.Question == "" {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "question field is required", nil)
		return
	}
	if utf8.RuneCountInString(payload.Question) > prompt.MaxQuestionRunes {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "question is too long", nil)
		return
	}

	base, _, cacheHit, err := h.knowledge.Get(c.Request.Context())
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return
	}
	c.Set("kb_cache_hit", cacheHit)
	c.Set("model", h.modelName)

	personalization := embedding.PersonalizationResult{}
	if h.personalizer != nil {
		if result, err := h.personalizer.Personalize(c.Request.Context(), payload.Question); err != nil {
			slog.Warn("personalization_lookup_failed", "error", err)
		} else {
			personalization = result
		}
	}

	chatID := uuid.New()
	var history []models.ChatHistory
	if payload.ChatID != "" && h.history != nil {
		parsed, err := uuid.Parse(payload.ChatID)
		if err != nil {
			httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "chatId must be a valid UUID", nil)
			return
		}
		chatID = parsed
		history, _ = h.history.ListRecentByChat(c.Request.Context(), chatID, h.maxTurns)

		if h.sessions != nil {
			_ = h.sessions.Touch(c.Request.Context(), chatID)
		}
	} else if payload.ChatID == "" && h.sessions != nil {
		title := payload.Question
		if len(title) > 60 {
			title = string([]rune(title)[:60]) + "..."
		}

		_, _ = h.sessions.CreateWithID(c.Request.Context(), models.ChatSession{
			ID:    chatID,
			Title: title,
		})
	}

	var turns []prompt.ChatTurn
	if len(history) > 0 {
		turns = make([]prompt.ChatTurn, len(history))
		for i, h := range history {
			turns[i] = prompt.ChatTurn{Question: h.UserInput, Answer: h.ResponseText}
		}
	}

	promptText := prompt.BuildMultiTurnPrompt(base, payload.Question, personalization, turns)
	answer := ""
	promptHash := sha256.Sum256([]byte(promptText))
	promptLength := len([]rune(promptText))

	c.Set("chat_id", chatID.String())
	c.Set("prompt_length", promptLength)

	started := time.Now()
	var providerErr error
	if h.provider != nil {
		resp, err := h.provider.Generate(c.Request.Context(), ai.Request{
			Prompt:      promptText,
			MaxTokens:   chatMaxOutputTokens,
			Temperature: 0.7, // Matched with Gemini provider
		})
		if err != nil {
			providerErr = err
		} else {
			answer = strings.TrimSpace(resp.Text)
		}
	}

	if answer == "" {
		answer = prompt.SummarizeForHuman(payload.Question, base)
	}

	if providerErr != nil {
		answer = "Maaf, terjadi kendala saat memproses pesan. Silakan coba lagi."
		slog.Warn("chat_generation_failed", "error", providerErr, "chat_id", chatID.String())
	}

	latency := time.Since(started)

	record := models.ChatHistory{
		ChatID:    chatID,
		UserInput: payload.Question,
		Model:     h.modelName,
		// The assembled prompt contains private knowledge-base context. Keep its
		// hash and size for diagnostics, but do not persist the content by default.
		Prompt:       "",
		PromptHash:   hex.EncodeToString(promptHash[:]),
		PromptLength: promptLength,
		ResponseText: answer,
		LatencyMS:    int(latency.Milliseconds()),
		CreatedAt:    time.Now(),
	}

	if h.history != nil {
		if _, err := h.history.Create(c.Request.Context(), record); err != nil {
			httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to store chat history", nil)
			return
		}
	}

	if h.analytics != nil {
		metadata := models.JSONB{
			"cache_hit":       cacheHit,
			"question_length": len([]rune(payload.Question)),
		}
		if payload.ChatID != "" {
			metadata["session_chat_id"] = payload.ChatID
		}
		if personalization.Enabled {
			metadata["personalization_weight"] = personalization.Weight
			metadata["personalization_snippets"] = len(personalization.Snippets)
			metadata["personalization_provider"] = personalization.Provider
		}
		if err := h.analytics.RecordChat(c.Request.Context(), analytics.RecordChatInput{
			Timestamp: time.Now(),
			Source:    c.GetHeader("X-Chat-Source"),
			Provider:  h.providerName,
			Duration:  latency,
			Success:   providerErr == nil,
			UserAgent: c.Request.UserAgent(),
			ChatID:    chatID,
			Metadata:  metadata,
		}); err != nil && !errors.Is(err, analytics.ErrAnalyticsDisabled) {
			slog.Warn("analytics_record_failed", "error", err, "chat_id", chatID.String())
		}
	}

	response := ChatResponse{
		ChatID: chatID.String(),
		Answer: answer,
		Model:  h.modelName,
	}

	c.JSON(http.StatusOK, response)
}

// HandleKnowledgeBase exposes the aggregated knowledge base with caching headers.
func (h *ChatHandler) HandleKnowledgeBase(c *gin.Context) {
	data, etag, cacheHit, err := h.knowledge.Get(c.Request.Context())
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return
	}

	if match := c.GetHeader("If-None-Match"); match != "" && match == etag {
		c.Header("ETag", etag)
		c.Status(http.StatusNotModified)
		return
	}

	maxAge := int(h.knowledge.CacheTTL().Seconds())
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
	c.Set("kb_cache_hit", cacheHit)

	c.JSON(http.StatusOK, data)
}

// HandleChatStream processes the chat question and streams the response back via SSE.
func (h *ChatHandler) HandleChatStream(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxChatBodyBytes)
	var payload ChatRequest
	if err := c.ShouldBindJSON(&payload); err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid chat request", nil)
		return
	}
	payload.Question = strings.TrimSpace(payload.Question)
	if payload.Question == "" {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "question field is required", nil)
		return
	}
	if utf8.RuneCountInString(payload.Question) > prompt.MaxQuestionRunes {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "question is too long", nil)
		return
	}

	base, _, cacheHit, err := h.knowledge.Get(c.Request.Context())
	if err != nil {
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load knowledge base", nil)
		return
	}
	c.Set("kb_cache_hit", cacheHit)
	c.Set("model", h.modelName)

	personalization := embedding.PersonalizationResult{}
	if h.personalizer != nil {
		if result, err := h.personalizer.Personalize(c.Request.Context(), payload.Question); err != nil {
			slog.Warn("personalization_lookup_failed", "error", err)
		} else {
			personalization = result
		}
	}

	chatID := uuid.New()
	var history []models.ChatHistory
	if payload.ChatID != "" && h.history != nil {
		parsed, err := uuid.Parse(payload.ChatID)
		if err != nil {
			httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "chatId must be a valid UUID", nil)
			return
		}
		chatID = parsed
		history, _ = h.history.ListRecentByChat(c.Request.Context(), chatID, h.maxTurns)

		if h.sessions != nil {
			_ = h.sessions.Touch(c.Request.Context(), chatID)
		}
	} else if payload.ChatID == "" && h.sessions != nil {
		title := payload.Question
		if len(title) > 60 {
			title = string([]rune(title)[:60]) + "..."
		}

		_, _ = h.sessions.CreateWithID(c.Request.Context(), models.ChatSession{
			ID:    chatID,
			Title: title,
		})
	}

	var turns []prompt.ChatTurn
	if len(history) > 0 {
		turns = make([]prompt.ChatTurn, len(history))
		for i, h := range history {
			turns[i] = prompt.ChatTurn{Question: h.UserInput, Answer: h.ResponseText}
		}
	}

	promptText := prompt.BuildMultiTurnPrompt(base, payload.Question, personalization, turns)
	promptHash := sha256.Sum256([]byte(promptText))
	promptLength := len([]rune(promptText))

	c.Set("chat_id", chatID.String())
	c.Set("prompt_length", promptLength)

	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")

	started := time.Now()
	var providerErr error
	var answerBuilder strings.Builder

	streamProvider, ok := h.provider.(ai.StreamProvider)

	sendChunk := func(text string, done bool) {
		chunk := map[string]any{
			"text": text,
			"done": done,
		}
		if done {
			chunk["chatId"] = chatID.String()
			chunk["model"] = h.modelName
		}

		b, _ := json.Marshal(chunk)
		c.Writer.Write([]byte("data: "))
		c.Writer.Write(b)
		c.Writer.Write([]byte("\n\n"))
		c.Writer.Flush()
	}

	if ok {
		ch, err := streamProvider.StreamGenerate(c.Request.Context(), ai.Request{
			Prompt:      promptText,
			MaxTokens:   chatMaxOutputTokens,
			Temperature: 0.7,
		})

		if err != nil {
			providerErr = err
		} else {
			streamCtx := c.Request.Context()
			streamDone := false

			for !streamDone {
				select {
				case <-streamCtx.Done():
					streamDone = true
					providerErr = streamCtx.Err()
				case chunk, ok := <-ch:
					if !ok {
						streamDone = true
						break
					}

					if chunk.Text != "" {
						answerBuilder.WriteString(chunk.Text)
						sendChunk(chunk.Text, false)
					}

					if chunk.Err != nil {
						providerErr = chunk.Err
						streamDone = true
						break
					}

					if chunk.Done {
						streamDone = true
						if chunk.FinishReason != "" && chunk.FinishReason != "STOP" {
							slog.Warn("chat_stream_finish_reason", "finish_reason", chunk.FinishReason, "chat_id", chatID.String())
						}
					}
				}
			}
		}
	} else if h.provider != nil {
		resp, err := h.provider.Generate(c.Request.Context(), ai.Request{
			Prompt:      promptText,
			MaxTokens:   chatMaxOutputTokens,
			Temperature: 0.7,
		})
		if err != nil {
			providerErr = err
		} else {
			answerBuilder.WriteString(strings.TrimSpace(resp.Text))
			sendChunk(answerBuilder.String(), false)
		}
	}

	answer := answerBuilder.String()

	if answer == "" && providerErr == nil {
		answer = prompt.SummarizeForHuman(payload.Question, base)
		sendChunk(answer, false)
	}

	if providerErr != nil {
		apology := "Maaf, terjadi kendala saat memproses pesan. Silakan coba lagi."
		if answerBuilder.Len() > 0 {
			// Partial text was already streamed; show the apology as its own paragraph.
			sendChunk("\n\n"+apology, false)
		} else {
			sendChunk(apology, false)
		}
		answer = apology
		slog.Warn("chat_stream_failed", "error", providerErr, "chat_id", chatID.String())
	}

	sendChunk("", true)

	latency := time.Since(started)

	record := models.ChatHistory{
		ChatID:       chatID,
		UserInput:    payload.Question,
		Model:        h.modelName,
		Prompt:       "",
		PromptHash:   hex.EncodeToString(promptHash[:]),
		PromptLength: promptLength,
		ResponseText: answer,
		LatencyMS:    int(latency.Milliseconds()),
		CreatedAt:    time.Now(),
	}

	// Wait for context cancellation check - if client disconnected, we still save history
	// with whatever answer we managed to generate, but it's okay to save it on another goroutine or wait.

	if h.history != nil {
		// Use a detached context for saving since the request context might be cancelled
		if _, err := h.history.Create(context.Background(), record); err != nil {
			slog.Warn("failed_to_store_chat_history", "error", err, "chat_id", chatID.String())
		}
	}

	if h.analytics != nil {
		metadata := models.JSONB{
			"cache_hit":       cacheHit,
			"question_length": len([]rune(payload.Question)),
			"streamed":        ok,
		}
		if payload.ChatID != "" {
			metadata["session_chat_id"] = payload.ChatID
		}
		if personalization.Enabled {
			metadata["personalization_weight"] = personalization.Weight
			metadata["personalization_snippets"] = len(personalization.Snippets)
			metadata["personalization_provider"] = personalization.Provider
		}
		if err := h.analytics.RecordChat(context.Background(), analytics.RecordChatInput{
			Timestamp: time.Now(),
			Source:    c.GetHeader("X-Chat-Source"),
			Provider:  h.providerName,
			Duration:  latency,
			Success:   providerErr == nil,
			UserAgent: c.Request.UserAgent(),
			ChatID:    chatID,
			Metadata:  metadata,
		}); err != nil && !errors.Is(err, analytics.ErrAnalyticsDisabled) {
			slog.Warn("analytics_record_failed", "error", err, "chat_id", chatID.String())
		}
	}
}
