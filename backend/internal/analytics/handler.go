package analytics

import (
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
)

const analyticsDateLayout = "2006-01-02"

// parseAnalyticsBoundary accepts both date-only form values from the admin UI
// and RFC3339 timestamps from API clients. Date-only ranges use an inclusive
// start and an exclusive end, so selecting a day includes that entire day.
func parseAnalyticsBoundary(raw string, end bool) (time.Time, error) {
	raw = strings.TrimSpace(raw)
	if len(raw) == len(analyticsDateLayout) {
		parsed, err := time.ParseInLocation(analyticsDateLayout, raw, time.UTC)
		if err != nil {
			return time.Time{}, err
		}
		if end {
			parsed = parsed.AddDate(0, 0, 1)
		}
		return parsed, nil
	}
	return time.Parse(time.RFC3339, raw)
}

// Handler exposes admin analytics endpoints.
type Handler struct {
	service *Service
	usage   *UsageStore
}

// NewHandler constructs a Handler.
func NewHandler(service *Service, usage *UsageStore) *Handler {
	return &Handler{service: service, usage: usage}
}

// bindRange reads the filters shared by every endpoint. On failure it has
// already written the error response.
func bindRange(c *gin.Context) (RangeFilter, bool) {
	filter := RangeFilter{Source: c.Query("source"), Provider: c.Query("provider")}
	for name, target := range map[string]*time.Time{"from": &filter.Start, "to": &filter.End} {
		raw := c.Query(name)
		if raw == "" {
			continue
		}
		parsed, err := parseAnalyticsBoundary(raw, name == "to")
		if err != nil {
			httpapi.RespondInvalid(c, map[string]string{name: "must be a date or an RFC 3339 timestamp"})
			return RangeFilter{}, false
		}
		*target = parsed
	}
	// The end is exclusive, so the day before from ends exactly where from begins.
	if !filter.Start.IsZero() && !filter.End.IsZero() && !filter.End.After(filter.Start) {
		httpapi.RespondInvalid(c, map[string]string{"to": "must be after from"})
		return RangeFilter{}, false
	}
	return filter, true
}

// Summary returns aggregated analytics metrics for the selected period.
func (h *Handler) Summary(c *gin.Context) {
	filter, ok := bindRange(c)
	if !ok {
		return
	}
	summary, err := h.service.Summary(c.Request.Context(), filter)
	if err != nil {
		h.fail(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, summary)
}

// Usage returns the tokens and estimated costs of AI calls.
func (h *Handler) Usage(c *gin.Context) {
	filter, ok := bindRange(c)
	if !ok {
		return
	}
	summary, err := h.usage.Summary(c.Request.Context(), filter)
	if err != nil {
		h.fail(c, err)
		return
	}
	httpapi.RespondData(c, http.StatusOK, summary)
}

// Events returns paginated analytics events (chat and custom).
func (h *Handler) Events(c *gin.Context) {
	h.listEvents(c, c.Query("type"))
}

// Leads returns analytics events filtered by lead type.
func (h *Handler) Leads(c *gin.Context) {
	h.listEvents(c, "lead")
}

func (h *Handler) listEvents(c *gin.Context, eventType string) {
	period, ok := bindRange(c)
	if !ok {
		return
	}
	page, limit := httpapi.Page(c)
	result, err := h.service.Events(c.Request.Context(), EventFilter{
		Start: period.Start, End: period.End, Source: period.Source, Provider: period.Provider,
		Type: eventType, Limit: limit, Offset: (page - 1) * limit,
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	httpapi.RespondList(c, http.StatusOK, result.Items, page, limit, result.Total)
}

func (h *Handler) fail(c *gin.Context, err error) {
	slog.ErrorContext(c.Request.Context(), "analytics_failed", "route", c.FullPath(), "error", err)
	httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to load analytics", nil)
}
