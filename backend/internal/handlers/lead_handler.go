package handlers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

const (
	maxLeadBodyBytes = 32 << 10
	leadSource       = "contact_form"
)

type leadStore interface {
	Create(ctx context.Context, lead models.Lead) (models.Lead, error)
}

type eventRecorder interface {
	RecordEvent(ctx context.Context, input analytics.RecordEventInput) error
}

// LeadHandler receives contact requests from the public site.
type LeadHandler struct {
	leads  leadStore
	events eventRecorder
}

// NewLeadHandler constructs a LeadHandler. events may be nil.
func NewLeadHandler(leads leadStore, events eventRecorder) *LeadHandler {
	return &LeadHandler{leads: leads, events: events}
}

type leadRequest struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Message string `json:"message"`
	// Website is a honeypot: hidden from people, filled in by simple bots.
	Website string `json:"website"`
}

func (r *leadRequest) validate() map[string]string {
	r.Name = strings.Join(strings.Fields(r.Name), " ")
	r.Email = strings.TrimSpace(r.Email)
	r.Message = strings.TrimSpace(r.Message)

	problems := map[string]string{}
	if n := utf8.RuneCountInString(r.Name); n < 2 || n > 120 {
		problems["name"] = "must be between 2 and 120 characters"
	}
	if parsed, err := mail.ParseAddress(r.Email); err != nil || parsed.Address != r.Email || len(r.Email) > 254 {
		problems["email"] = "must be a valid email address"
	}
	if n := utf8.RuneCountInString(r.Message); n < 10 || n > 4000 {
		problems["message"] = "must be between 10 and 4000 characters"
	}
	return problems
}

// Create stores a contact request.
func (h *LeadHandler) Create(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxLeadBodyBytes)
	var req leadRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid request body", nil)
		return
	}
	if req.Website != "" {
		// Same response as success, so the bot learns nothing.
		slog.Info("lead_honeypot_triggered")
		httpapi.RespondData(c, http.StatusCreated, gin.H{"status": "received"})
		return
	}
	if problems := req.validate(); len(problems) > 0 {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid lead", problems)
		return
	}
	if _, err := h.leads.Create(c.Request.Context(), models.Lead{
		Name: req.Name, Email: req.Email, Message: req.Message, Source: leadSource,
	}); err != nil {
		slog.Error("lead_store_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to store lead", nil)
		return
	}
	if h.events != nil {
		// Counts the conversion only; the contact details stay in leads.
		err := h.events.RecordEvent(c.Request.Context(), analytics.RecordEventInput{
			Timestamp: time.Now(), Type: "lead", Source: leadSource, Success: true,
		})
		if err != nil && !errors.Is(err, analytics.ErrAnalyticsDisabled) {
			slog.Warn("analytics_record_failed", "error", err)
		}
	}
	httpapi.RespondData(c, http.StatusCreated, gin.H{"status": "received"})
}
