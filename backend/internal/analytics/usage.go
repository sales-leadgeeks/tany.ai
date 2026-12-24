package analytics

import (
	"context"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// Task says what a call to an AI provider was for.
type Task string

const (
	TaskChat      Task = "chat"
	TaskEmbedding Task = "embedding"
	TaskTest      Task = "test"
)

// CallStatus says how a call to an AI provider ended.
type CallStatus string

const (
	CallOK        CallStatus = "ok"
	CallError     CallStatus = "error"
	CallCancelled CallStatus = "cancelled"
)

// Call is one call to an AI provider. It holds nothing about the visitor.
type Call struct {
	Task    Task
	Source  ai.Source
	Status  CallStatus
	Usage   ai.Usage
	Latency time.Duration
	// CostUSD is nil when the price of the model is unknown.
	CostUSD *float64
}

// UsageTotals adds up calls.
type UsageTotals struct {
	Calls            int64 `db:"calls" json:"calls"`
	Failed           int64 `db:"failed" json:"failed"`
	PromptTokens     int64 `db:"prompt_tokens" json:"promptTokens"`
	CachedTokens     int64 `db:"cached_tokens" json:"cachedTokens"`
	CompletionTokens int64 `db:"completion_tokens" json:"completionTokens"`
	ThoughtTokens    int64 `db:"thought_tokens" json:"thoughtTokens"`
	// CostUSD leaves out the calls counted by Unpriced.
	CostUSD  float64 `db:"cost_usd" json:"costUsd"`
	Unpriced int64   `db:"unpriced" json:"unpriced"`
}

// ModelUsage is the usage of one model for one task.
type ModelUsage struct {
	Provider string `db:"provider" json:"provider"`
	Model    string `db:"model" json:"model"`
	Task     Task   `db:"task" json:"task"`
	UsageTotals
}

// DailyUsage is the usage of one provider on one day (UTC).
type DailyUsage struct {
	Date     time.Time `db:"date" json:"date"`
	Provider string    `db:"provider" json:"provider"`
	UsageTotals
}

// UsageSummary reports the AI usage of a period.
type UsageSummary struct {
	RangeStart time.Time    `json:"rangeStart"`
	RangeEnd   time.Time    `json:"rangeEnd"`
	Totals     UsageTotals  `json:"totals"`
	Models     []ModelUsage `json:"models"`
	Daily      []DailyUsage `json:"daily"`
}

// UsageStore records calls to AI providers. It works whether or not visitor
// analytics is enabled, because the owner pays for the calls either way.
type UsageStore struct {
	db *sqlx.DB
}

// NewUsageStore constructs a UsageStore.
func NewUsageStore(db *sqlx.DB) *UsageStore {
	return &UsageStore{db: db}
}

// Record stores one call.
func (s *UsageStore) Record(ctx context.Context, call Call) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO ai_usage (tenant_id, task, provider, model, status, prompt_tokens, cached_tokens,
			completion_tokens, thought_tokens, latency_ms, cost_usd)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
		tenant.ID(ctx), call.Task, call.Source.Provider, call.Source.Model, call.Status,
		call.Usage.PromptTokens, call.Usage.CachedTokens, call.Usage.CompletionTokens, call.Usage.ThoughtTokens,
		call.Latency.Milliseconds(), call.CostUSD)
	return err
}

const usageColumns = `
	COUNT(*) AS calls,
	COUNT(*) FILTER (WHERE status = 'error') AS failed,
	COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
	COALESCE(SUM(cached_tokens), 0) AS cached_tokens,
	COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
	COALESCE(SUM(thought_tokens), 0) AS thought_tokens,
	COALESCE(SUM(cost_usd), 0)::float8 AS cost_usd,
	COUNT(*) FILTER (WHERE cost_usd IS NULL) AS unpriced
FROM ai_usage
WHERE created_at >= $1 AND created_at < $2 AND ($3 = '' OR provider = $3) AND tenant_id = $4`

// Summary adds up the calls of a period.
func (s *UsageStore) Summary(ctx context.Context, filter RangeFilter) (UsageSummary, error) {
	filter = filter.withDefaults()
	summary := UsageSummary{RangeStart: filter.Start, RangeEnd: filter.End, Models: []ModelUsage{}, Daily: []DailyUsage{}}
	args := []any{filter.Start, filter.End, filter.Provider, tenant.ID(ctx)}
	if err := s.db.GetContext(ctx, &summary.Totals, `SELECT `+usageColumns, args...); err != nil {
		return UsageSummary{}, err
	}
	if err := s.db.SelectContext(ctx, &summary.Models, `SELECT provider, model, task, `+usageColumns+`
		GROUP BY provider, model, task ORDER BY cost_usd DESC, calls DESC, provider, model, task`, args...); err != nil {
		return UsageSummary{}, err
	}
	err := s.db.SelectContext(ctx, &summary.Daily, `SELECT date_trunc('day', created_at, 'UTC') AS date, provider, `+usageColumns+`
		GROUP BY date, provider ORDER BY date, provider`, args...)
	return summary, err
}
