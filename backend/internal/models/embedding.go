package models

import (
	"time"

	"github.com/google/uuid"
)

// Embedding is a piece of the knowledge base with its semantic vector.
type Embedding struct {
	Kind     string
	RefID    *uuid.UUID
	Content  string
	Vector   []float32
	Metadata JSONB
}

// EmbeddingMatch captures similarity search results.
type EmbeddingMatch struct {
	ID       uuid.UUID  `db:"id"`
	Kind     string     `db:"kind"`
	RefID    *uuid.UUID `db:"ref_id"`
	Content  string     `db:"content"`
	Metadata JSONB      `db:"metadata"`
	Score    float64    `db:"score"`
}

// EmbeddingConfig stores personalization settings persisted in the database.
type EmbeddingConfig struct {
	Weight          float64    `json:"weight"`
	LastReindexedAt *time.Time `json:"lastReindexedAt"`
	LastResetAt     *time.Time `json:"lastResetAt"`
}
