package handlers

import (
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

const (
	maxSessionTitleRunes  = 120
	maxSessionBodyBytes   = 4 << 10
	maxListedSessions     = 50
	maxReturnedChatTurns  = 50
	autoSessionTitleRunes = 60
)

// SessionHandler exposes a visitor's own conversations. Every operation is
// scoped to the visitor token.
type SessionHandler struct {
	sessions repos.SessionRepository
	history  repos.ChatHistoryRepository
}

// NewSessionHandler constructs a SessionHandler.
func NewSessionHandler(sessions repos.SessionRepository, history repos.ChatHistoryRepository) *SessionHandler {
	return &SessionHandler{sessions: sessions, history: history}
}

// bindTitle reads {"title": "..."}. An empty body is accepted when optional.
func bindTitle(c *gin.Context, optional bool) (string, bool) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxSessionBodyBytes)
	var body struct {
		Title string `json:"title"`
	}
	if err := c.ShouldBindJSON(&body); err != nil && !(optional && errors.Is(err, io.EOF)) {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid request body", nil)
		return "", false
	}
	title := strings.Join(strings.Fields(body.Title), " ")
	if title == "" && !optional {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "title is required", map[string]string{"title": "required"})
		return "", false
	}
	return prompt.TruncateRunes(title, maxSessionTitleRunes), true
}

func sessionID(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid session ID", nil)
		return uuid.Nil, false
	}
	return id, true
}

func respondSessionError(c *gin.Context, err error) {
	if errors.Is(err, repos.ErrNotFound) {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "session not found", nil)
		return
	}
	httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "session request failed", nil)
}

// CreateSession starts an empty conversation.
func (h *SessionHandler) CreateSession(c *gin.Context) {
	title, ok := bindTitle(c, true)
	if !ok {
		return
	}
	created, err := h.sessions.Create(c.Request.Context(), models.ChatSession{Title: title, OwnerHash: visitorOwner(c)})
	if err != nil {
		respondSessionError(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusCreated, created)
}

// ListSessions returns the caller's conversations, most recent first. Callers
// without a visitor token get an empty list.
func (h *SessionHandler) ListSessions(c *gin.Context) {
	sessions, err := h.sessions.ListByOwner(c.Request.Context(), visitorOwner(c), maxListedSessions)
	if err != nil {
		respondSessionError(c, err)
		return
	}
	if sessions == nil {
		sessions = []models.ChatSession{}
	}
	httpapi.RespondData(c, http.StatusOK, sessions)
}

// GetMessages returns the most recent turns in chronological order.
func (h *SessionHandler) GetMessages(c *gin.Context) {
	id, ok := sessionID(c)
	if !ok {
		return
	}
	if _, err := h.sessions.Open(c.Request.Context(), id, visitorOwner(c)); err != nil {
		respondSessionError(c, err)
		return
	}
	history, err := h.history.ListRecentByChat(c.Request.Context(), id, maxReturnedChatTurns)
	if err != nil {
		respondSessionError(c, err)
		return
	}
	messages := make([]dto.ChatMessageResponse, 0, len(history))
	for _, row := range slices.Backward(history) {
		messages = append(messages, dto.NewChatMessageResponse(row))
	}
	httpapi.RespondData(c, http.StatusOK, messages)
}

// UpdateTitle renames a conversation.
func (h *SessionHandler) UpdateTitle(c *gin.Context) {
	id, ok := sessionID(c)
	if !ok {
		return
	}
	title, ok := bindTitle(c, false)
	if !ok {
		return
	}
	session, err := h.sessions.UpdateTitle(c.Request.Context(), id, visitorOwner(c), title)
	if err != nil {
		respondSessionError(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, session)
}

// DeleteSession removes a conversation and its messages.
func (h *SessionHandler) DeleteSession(c *gin.Context) {
	id, ok := sessionID(c)
	if !ok {
		return
	}
	if err := h.sessions.Delete(c.Request.Context(), id, visitorOwner(c)); err != nil {
		respondSessionError(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, gin.H{"message": "Session deleted"})
}
