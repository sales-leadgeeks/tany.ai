package metrics

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/stretchr/testify/require"
)

func scrape(handler http.Handler, authorization string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	request.Header.Set("Authorization", authorization)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func fakeDatabase(t *testing.T) *sql.DB {
	database, _, err := sqlmock.New()
	require.NoError(t, err)
	t.Cleanup(func() { _ = database.Close() })
	return database
}

func TestMetricsAreForThoseWithTheToken(t *testing.T) {
	const token = "scrape-token-0123456789"
	handler := Handler(fakeDatabase(t), token)
	require.Equal(t, http.StatusOK, scrape(handler, "Bearer "+token).Code)
	for _, wrong := range []string{"", token, "Bearer", "Bearer ", "Bearer x" + token, "Basic " + token} {
		require.Equal(t, http.StatusUnauthorized, scrape(handler, wrong).Code, wrong)
	}
	require.Equal(t, http.StatusNotFound, scrape(Handler(nil, ""), "Bearer ").Code)
}

func TestMetrics(t *testing.T) {
	// The counters belong to the process, so an earlier run has to be undone.
	for _, vector := range []interface{ Reset() }{requests, requestDuration, aiCalls, aiDuration, aiTokens, aiCost, chatAnswers, jobDuration, jobSuccess} {
		vector.Reset()
	}
	chatsInProgress.Set(0)
	cost := 0.25
	Request("GET", "/api/v1/knowledge-base", 200, 20*time.Millisecond)
	Request("PROPFIND", "unmatched", 404, time.Millisecond)
	AI(AICall{Task: "chat", Provider: "openai", Model: "m", Status: "ok", Duration: time.Second, Input: 100, CachedInput: 40, Output: 20, CostUSD: &cost})
	AI(AICall{Task: "chat", Provider: "gemini", Model: "g", Status: "error", Duration: time.Second})
	Chat(ChatFallback)
	done := ChatStarted()
	Job("retention", "succeeded", true, time.Second)

	body := scrape(Handler(fakeDatabase(t), "scrape-token-0123456789"), "Bearer scrape-token-0123456789").Body.String()
	for _, want := range []string{
		`tanyai_http_requests_total{method="GET",route="/api/v1/knowledge-base",status="200"} 1`,
		`tanyai_http_requests_total{method="other",route="unmatched",status="404"} 1`,
		`tanyai_http_request_duration_seconds_bucket{method="GET",route="/api/v1/knowledge-base",le="0.025"} 1`,
		`tanyai_ai_calls_total{model="g",provider="gemini",status="error",task="chat"} 1`,
		`tanyai_ai_tokens_total{kind="cached_input",model="m",provider="openai"} 40`,
		`tanyai_ai_cost_usd_total{model="m",provider="openai"} 0.25`,
		`tanyai_chat_answers_total{result="fallback"} 1`,
		`tanyai_chats_in_progress 1`,
		`tanyai_job_duration_seconds_count{kind="retention",status="succeeded"} 1`,
		`tanyai_job_last_success_timestamp_seconds{kind="retention"} 1.`,
		`go_sql_open_connections{db_name="postgres"}`,
		`go_goroutines`,
	} {
		require.Contains(t, body, want)
	}
	require.NotContains(t, body, `provider="gemini",model="g"`, "no token series for a failed call")
	done()
}
