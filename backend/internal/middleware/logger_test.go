package middleware

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/logging"
	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/trace"
	"go.opentelemetry.io/otel/trace/noop"
)

// captureLog replaces the default logger for the duration of a test.
func captureLog(t *testing.T, level slog.Level) func() []map[string]any {
	t.Helper()
	var out bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(logging.New(&out, level))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return func() []map[string]any {
		var lines []map[string]any
		for line := range strings.Lines(out.String()) {
			var entry map[string]any
			require.NoError(t, json.Unmarshal([]byte(line), &entry))
			lines = append(lines, entry)
		}
		return lines
	}
}

func TestObserveLogsRequests(t *testing.T) {
	gin.SetMode(gin.TestMode)
	lines := captureLog(t, slog.LevelInfo)
	engine := gin.New()
	engine.Use(RequestID(), Observe(), RecoverWithLog())
	engine.GET("/leads/:id", func(c *gin.Context) {
		AddLogAttrs(c, slog.Bool("cache_hit", true))
		AddLogAttrs(c, slog.String("chat_id", "c1"))
		slog.InfoContext(c.Request.Context(), "inside")
		c.String(http.StatusOK, "hello")
	})
	engine.GET("/broken", func(*gin.Context) { panic("lookup of sari@example.com") })
	engine.GET("/livez", func(c *gin.Context) { c.Status(http.StatusOK) })
	for _, target := range []string{"/leads/42?q=sari@example.com", "/broken", "/livez", "/wp-admin/x.php?token=abc"} {
		request := httptest.NewRequest(http.MethodGet, target, nil)
		request.Header.Set("X-Request-ID", "req-7")
		request.RemoteAddr = "203.0.113.77:1234"
		engine.ServeHTTP(httptest.NewRecorder(), request)
	}

	got := lines()
	require.Len(t, got, 5, "health checks are left out")
	for _, line := range got {
		require.Equal(t, "req-7", line["request_id"])
	}
	require.Equal(t, "inside", got[0]["msg"])
	require.Equal(t, "request", got[1]["msg"])
	require.Equal(t, "/leads/:id", got[1]["route"])
	require.Equal(t, "203.0.113.0/24", got[1]["client_net"])
	require.Equal(t, 200., got[1]["status"])
	require.Equal(t, 5., got[1]["bytes"])
	require.Equal(t, true, got[1]["cache_hit"])
	require.Equal(t, "c1", got[1]["chat_id"])
	require.Equal(t, "panic", got[2]["msg"])
	require.Equal(t, "ERROR", got[3]["level"])
	require.Equal(t, "unmatched", got[4]["route"])
	all, err := json.Marshal(got)
	require.NoError(t, err)
	for _, secret := range []string{"sari", "token=abc", "203.0.113.77"} {
		require.NotContains(t, string(all), secret)
	}
}

func TestHealthChecksAreNotTraced(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	traced := map[string]bool{}
	handler := func(c *gin.Context) { traced[c.FullPath()] = trace.SpanFromContext(c.Request.Context()).IsRecording() }
	engine.GET("/readyz", Observe(), handler)
	engine.GET("/api/v1/knowledge-base", Observe(), handler)

	provider := sdktrace.NewTracerProvider()
	otel.SetTracerProvider(provider)
	t.Cleanup(func() { otel.SetTracerProvider(noop.NewTracerProvider()) })
	for path := range map[string]bool{"/readyz": true, "/api/v1/knowledge-base": true} {
		engine.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
	}
	require.Equal(t, map[string]bool{"/readyz": false, "/api/v1/knowledge-base": true}, traced)
}
