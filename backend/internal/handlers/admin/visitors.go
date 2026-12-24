package admin

import (
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/csvexport"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

const maxSearchRunes = 200

// VisitorsHandler lets the admin review what visitors sent: leads and chats.
type VisitorsHandler struct {
	leads         repos.LeadRepository
	conversations repos.ConversationRepository
}

// NewVisitorsHandler constructs a VisitorsHandler.
func NewVisitorsHandler(leads repos.LeadRepository, conversations repos.ConversationRepository) *VisitorsHandler {
	return &VisitorsHandler{leads: leads, conversations: conversations}
}

func searchQuery(c *gin.Context) string {
	runes := []rune(strings.TrimSpace(c.Query("q")))
	return string(runes[:min(len(runes), maxSearchRunes)])
}

func pathID(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid id", nil)
		return uuid.Nil, false
	}
	return id, true
}

// ListLeads returns contact requests, newest first.
func (h *VisitorsHandler) ListLeads(c *gin.Context) {
	params := parseListParams(c)
	leads, total, err := h.leads.List(c.Request.Context(), params, searchQuery(c))
	if handleListError(c, err) {
		return
	}
	httpapi.RespondList(c, http.StatusOK, leads, params.Page, params.Limit, total)
}

// DeleteLead removes one contact request.
func (h *VisitorsHandler) DeleteLead(c *gin.Context) {
	id, ok := pathID(c)
	if !ok || handleRepoError(c, h.leads.Delete(c.Request.Context(), id)) {
		return
	}
	c.Status(http.StatusNoContent)
}

// ExportLeads streams the matching leads as CSV.
func (h *VisitorsHandler) ExportLeads(c *gin.Context) {
	exportCSV(c, "leads", []string{"id", "created_at_utc", "name", "email", "message", "source"},
		func(row func(...string) error) error {
			return h.leads.Each(c.Request.Context(), searchQuery(c), func(lead models.Lead) error {
				return row(lead.ID.String(), csvexport.Time(lead.CreatedAt), lead.Name, lead.Email, lead.Message, lead.Source)
			})
		})
}

// ListConversations returns chats, most recently active first.
func (h *VisitorsHandler) ListConversations(c *gin.Context) {
	params := parseListParams(c)
	conversations, total, err := h.conversations.List(c.Request.Context(), params, searchQuery(c))
	if handleListError(c, err) {
		return
	}
	httpapi.RespondList(c, http.StatusOK, conversations, params.Page, params.Limit, total)
}

// GetConversation returns every message of one chat, oldest first.
func (h *VisitorsHandler) GetConversation(c *gin.Context) {
	id, ok := pathID(c)
	if !ok {
		return
	}
	rows, err := h.conversations.Messages(c.Request.Context(), id)
	if handleRepoError(c, err) {
		return
	}
	messages := make([]dto.ChatMessageResponse, len(rows))
	for i, row := range rows {
		messages[i] = dto.NewChatMessageResponse(row)
	}
	httpapi.RespondData(c, http.StatusOK, messages)
}

// DeleteConversation removes a chat and its messages.
func (h *VisitorsHandler) DeleteConversation(c *gin.Context) {
	id, ok := pathID(c)
	if !ok || handleRepoError(c, h.conversations.Delete(c.Request.Context(), id)) {
		return
	}
	c.Status(http.StatusNoContent)
}

// ExportConversations streams the messages of the matching chats as CSV.
func (h *VisitorsHandler) ExportConversations(c *gin.Context) {
	exportCSV(c, "chats", []string{"chat_id", "created_at_utc", "question", "answer", "model"},
		func(row func(...string) error) error {
			return h.conversations.EachMessage(c.Request.Context(), searchQuery(c), func(m models.ChatHistory) error {
				return row(m.ChatID.String(), csvexport.Time(m.CreatedAt), m.UserInput, m.ResponseText, m.Model)
			})
		})
}

func exportCSV(c *gin.Context, name string, header []string, produce func(row func(...string) error) error) {
	filename := "tanyai-" + name + "-" + time.Now().UTC().Format("20060102-150405") + ".csv"
	c.Header("Content-Type", "text/csv; charset=utf-8")
	c.Header("Content-Disposition", `attachment; filename="`+filename+`"`)
	c.Header("Cache-Control", "no-store")
	c.Status(http.StatusOK)

	file, err := csvexport.New(c.Writer, header...)
	if err == nil {
		produceErr := produce(file.Row)
		if produceErr != nil {
			slog.Error("csv_export_failed", "export", name, "error", produceErr)
		}
		err = file.Close(produceErr)
	}
	if err != nil {
		slog.Warn("csv_export_write_failed", "export", name, "error", err)
	}
}
