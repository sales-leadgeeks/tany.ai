package models

import (
	"time"

	"github.com/google/uuid"
)

// ChatSession groups related chat messages into a conversation.
type ChatSession struct {
	ID    uuid.UUID `db:"id" json:"id"`
	Title string    `db:"title" json:"title"`
	// OwnerHash is the SHA-256 of the visitor token that owns the conversation.
	// Empty means nobody has claimed it yet.
	OwnerHash string    `db:"owner_hash" json:"-"`
	CreatedAt time.Time `db:"created_at" json:"createdAt"`
	UpdatedAt time.Time `db:"updated_at" json:"updatedAt"`
}
