package repos

import (
	"context"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// ConversationRepository gives the admin access to every visitor's chats.
// Visitors use SessionRepository, which is scoped to their own.
type ConversationRepository interface {
	List(ctx context.Context, params ListParams, search string) ([]models.Conversation, int64, error)
	Messages(ctx context.Context, id uuid.UUID) ([]models.ChatHistory, error)
	// EachMessage streams every message of the matching conversations, grouped
	// by conversation and oldest first within one.
	EachMessage(ctx context.Context, search string, visit func(models.ChatHistory) error) error
	Delete(ctx context.Context, id uuid.UUID) error
}

// NewConversationRepository constructs a SQL-backed repository.
func NewConversationRepository(db *sqlx.DB) ConversationRepository {
	return &conversationRepository{db: db}
}

type conversationRepository struct {
	db *sqlx.DB
}

const (
	// Sessions without messages carry no information for the admin.
	conversationFilter = ` FROM chat_sessions s
		WHERE s.tenant_id = $2 AND EXISTS (SELECT 1 FROM chat_history h WHERE h.chat_id = s.id AND h.tenant_id = s.tenant_id
			AND ($1 = '%%' OR s.title ILIKE $1 OR h.user_input ILIKE $1 OR h.response_text ILIKE $1))`
	chatHistoryColumns = `h.id, h.chat_id, h.user_input, h.model, h.prompt, h.prompt_hash,
		h.prompt_length, h.response_text, h.latency_ms, h.created_at`
)

func (r *conversationRepository) List(ctx context.Context, params ListParams, search string) ([]models.Conversation, int64, error) {
	if params.SortField == "" && params.SortDir == "" {
		params.SortDir = "desc"
	}
	orderBy, err := params.ValidateSort(map[string]string{
		"updated_at": "s.updated_at",
		"created_at": "s.created_at",
	}, "updated_at")
	if err != nil {
		return nil, 0, err
	}
	pattern := containsPattern(search)
	conversations := []models.Conversation{}
	if err := r.db.SelectContext(ctx, &conversations,
		`SELECT s.id, s.title, s.created_at, s.updated_at,
			(SELECT COUNT(*) FROM chat_history m WHERE m.chat_id = s.id AND m.tenant_id = s.tenant_id) AS message_count`+
			conversationFilter+` ORDER BY `+orderBy+`, s.id LIMIT $3 OFFSET $4`,
		pattern, tenant.ID(ctx), params.Limit, params.Offset()); err != nil {
		return nil, 0, err
	}
	var total int64
	if err := r.db.GetContext(ctx, &total, `SELECT COUNT(*)`+conversationFilter, pattern, tenant.ID(ctx)); err != nil {
		return nil, 0, err
	}
	return conversations, total, nil
}

func (r *conversationRepository) Messages(ctx context.Context, id uuid.UUID) ([]models.ChatHistory, error) {
	messages := []models.ChatHistory{}
	if err := r.db.SelectContext(ctx, &messages,
		`SELECT `+chatHistoryColumns+` FROM chat_history h WHERE h.chat_id = $1 AND h.tenant_id = $2 ORDER BY h.created_at, h.id`, id, tenant.ID(ctx)); err != nil {
		return nil, err
	}
	if len(messages) == 0 {
		return nil, ErrNotFound
	}
	return messages, nil
}

func (r *conversationRepository) EachMessage(ctx context.Context, search string, visit func(models.ChatHistory) error) error {
	return eachRow(ctx, r.db, visit,
		`SELECT `+chatHistoryColumns+` FROM chat_history h
		JOIN chat_sessions parent ON parent.id = h.chat_id
		WHERE h.tenant_id = $2 AND h.chat_id IN (SELECT s.id`+conversationFilter+`)
		ORDER BY parent.created_at DESC, h.chat_id, h.created_at, h.id`, containsPattern(search), tenant.ID(ctx))
}

func (r *conversationRepository) Delete(ctx context.Context, id uuid.UUID) error {
	return execOne(ctx, r.db, `DELETE FROM chat_sessions WHERE id = $1 AND tenant_id = $2`, id, tenant.ID(ctx))
}

// eachRow scans one row at a time, so exports do not load the table into memory.
func eachRow[T any](ctx context.Context, db *sqlx.DB, visit func(T) error, query string, args ...any) error {
	rows, err := db.QueryxContext(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var row T
		if err := rows.StructScan(&row); err != nil {
			return err
		}
		if err := visit(row); err != nil {
			return err
		}
	}
	return rows.Err()
}

// execOne runs a statement that must affect a row.
func execOne(ctx context.Context, db sqlx.ExecerContext, query string, args ...any) error {
	result, err := db.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrNotFound
	}
	return nil
}
