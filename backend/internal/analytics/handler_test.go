package analytics

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestParseAnalyticsBoundaryDateOnlyUsesExclusiveEnd(t *testing.T) {
	start, err := parseAnalyticsBoundary("2026-08-09", false)
	if err != nil {
		t.Fatalf("parse start: %v", err)
	}
	end, err := parseAnalyticsBoundary("2026-08-09", true)
	if err != nil {
		t.Fatalf("parse end: %v", err)
	}

	expectedStart := time.Date(2026, 8, 9, 0, 0, 0, 0, time.UTC)
	expectedEnd := expectedStart.AddDate(0, 0, 1)
	if !start.Equal(expectedStart) || !end.Equal(expectedEnd) {
		t.Fatalf("expected [%s, %s), got [%s, %s)", expectedStart, expectedEnd, start, end)
	}
}

func TestParseAnalyticsBoundaryPreservesTimestamp(t *testing.T) {
	value := "2026-08-09T12:34:56Z"
	parsed, err := parseAnalyticsBoundary(value, true)
	if err != nil {
		t.Fatalf("parse timestamp: %v", err)
	}
	if parsed.Format(time.RFC3339) != value {
		t.Fatalf("expected timestamp to be preserved, got %s", parsed.Format(time.RFC3339))
	}
}

func TestEndpointsCheckTheirInputAndHideFailures(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testdb.New(t)
	handler := NewHandler(NewService(NewRepository(db), true), NewUsageStore(db))
	router := gin.New()
	router.Use(testdb.Tenant())
	routes := map[string]gin.HandlerFunc{"/summary": handler.Summary, "/usage": handler.Usage, "/events": handler.Events, "/leads": handler.Leads}
	for path, route := range routes {
		router.GET(path, route)
	}
	get := func(url string) (int, string) {
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, url, nil))
		return recorder.Code, recorder.Body.String()
	}
	for path := range routes {
		for query, field := range map[string]string{"from=yesterday": "from", "to=2026-13-01": "to", "from=2026-02-02&to=2026-02-01": "to"} {
			status, body := get(path + "?" + query)
			require.Equal(t, http.StatusBadRequest, status, path+query)
			require.Contains(t, body, `"`+field+`"`)
		}
		status, _ := get(path + "?from=2026-02-01&to=2026-02-01")
		require.Equal(t, http.StatusOK, status, "one day is a period")
	}
	require.NoError(t, db.Close())
	for path := range routes {
		status, body := get(path)
		require.Equal(t, http.StatusInternalServerError, status)
		require.NotContains(t, body, "sql")
	}
}
