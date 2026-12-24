package dto

import (
	"time"

	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

// ChatMessageResponse is one stored question and answer. Prompt diagnostics stay
// internal.
type ChatMessageResponse struct {
	ID           uuid.UUID `json:"id"`
	ChatID       uuid.UUID `json:"chatId"`
	UserInput    string    `json:"userInput"`
	ResponseText string    `json:"responseText"`
	Model        string    `json:"model"`
	CreatedAt    time.Time `json:"createdAt"`
}

// NewChatMessageResponse converts a stored turn.
func NewChatMessageResponse(row models.ChatHistory) ChatMessageResponse {
	return ChatMessageResponse{
		ID:           row.ID,
		ChatID:       row.ChatID,
		UserInput:    row.UserInput,
		ResponseText: row.ResponseText,
		Model:        row.Model,
		CreatedAt:    row.CreatedAt,
	}
}
