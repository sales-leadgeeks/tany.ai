package dto

import (
	"strings"

	"github.com/google/uuid"
)

// ReorderRequest is the body of every reorder endpoint: the new position of
// each listed record.
type ReorderRequest []ReorderItem

// ReorderItem is the new position of one record.
type ReorderItem struct {
	ID    uuid.UUID `json:"id" binding:"required"`
	Order int       `json:"order" binding:"min=0,max=100000"`
}

func trim(fields ...*string) {
	for _, field := range fields {
		*field = strings.TrimSpace(*field)
	}
}
