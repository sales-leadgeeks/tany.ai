package assistant

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
)

// Handler exposes the AI settings to administrators.
type Handler struct {
	service *Service
}

// NewHandler constructs a Handler.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// Get returns the settings and the available providers.
func (h *Handler) Get(c *gin.Context) {
	overview, err := h.service.Overview(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, overview)
}

// Put saves the settings.
func (h *Handler) Put(c *gin.Context) {
	settings := defaultSettings(h.service.cfg)
	if !httpapi.BindJSON(c, &settings) {
		return
	}
	if problems := settings.problems(h.service.cfg); len(problems) > 0 {
		httpapi.RespondInvalid(c, problems)
		return
	}
	if err := h.service.settings.Save(c.Request.Context(), settingsKey, settings); err != nil {
		h.fail(c, err)
		return
	}
	h.Get(c)
}

// Delete goes back to the environment variables.
func (h *Handler) Delete(c *gin.Context) {
	if err := h.service.settings.Delete(c.Request.Context(), settingsKey); err != nil {
		h.fail(c, err)
		return
	}
	h.Get(c)
}

// TestRequest asks one model a question, with settings that need not be saved.
type TestRequest struct {
	Chat   ChatSettings `json:"chat"`
	Prompt string       `json:"prompt" binding:"required,max=2000"`
}

// Normalize implements httpapi.Normalizer.
func (r *TestRequest) Normalize() {
	r.Prompt = strings.TrimSpace(r.Prompt)
	r.Chat.Model = strings.TrimSpace(r.Chat.Model)
	r.Chat.Fallbacks = nil
}

// TestResult is the answer of a tested model.
type TestResult struct {
	Provider         string          `json:"provider"`
	Model            string          `json:"model"`
	Answer           string          `json:"answer"`
	FinishReason     ai.FinishReason `json:"finishReason"`
	LatencyMS        int64           `json:"latencyMs"`
	PromptTokens     int             `json:"promptTokens"`
	CompletionTokens int             `json:"completionTokens"`
	ThoughtTokens    int             `json:"thoughtTokens"`
	// CostUSD is null when the price of the model is unknown.
	CostUSD *float64 `json:"costUsd"`
}

// Test runs a prompt against the given model.
func (h *Handler) Test(c *gin.Context) {
	var request TestRequest
	if !httpapi.BindJSON(c, &request) {
		return
	}
	if problems := request.Chat.problems(h.service.cfg); len(problems) > 0 {
		httpapi.RespondInvalid(c, problems)
		return
	}
	resp, latency, cost, err := h.service.Test(c.Request.Context(), request.Chat, request.Prompt)
	if err != nil {
		// Unlike visitors, an administrator needs to know what went wrong.
		details := gin.H{"reason": err.Error()}
		var failure *ai.APIError
		if errors.As(err, &failure) {
			details["status"], details["message"] = failure.Status, failure.Message
		}
		httpapi.RespondError(c, http.StatusBadGateway, httpapi.ErrorCodeExternal, "the AI provider did not answer", details)
		return
	}
	httpapi.RespondData(c, http.StatusOK, TestResult{
		Provider:         resp.Source.Provider,
		Model:            resp.Source.Model,
		Answer:           resp.Text,
		FinishReason:     resp.FinishReason,
		LatencyMS:        latency.Milliseconds(),
		PromptTokens:     resp.Usage.PromptTokens,
		CompletionTokens: resp.Usage.CompletionTokens,
		ThoughtTokens:    resp.Usage.ThoughtTokens,
		CostUSD:          cost,
	})
}

func (h *Handler) fail(c *gin.Context, err error) {
	slog.Error("ai_settings_failed", "route", c.FullPath(), "request_id", c.GetString("request_id"), "error", err)
	httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
}
