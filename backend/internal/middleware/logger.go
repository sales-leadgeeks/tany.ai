package middleware

import (
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/metrics"
	"github.com/tanydotai/tanyai/backend/internal/tracing"
	"go.opentelemetry.io/otel/propagation"
)

const (
	logAttrsKey    = "log_attrs"
	unmatchedRoute = "unmatched"
)

// probeRoutes are called every few seconds by machines.
var probeRoutes = []string{"/livez", "/readyz", "/healthz", "/metrics"}

// Observe logs, counts and traces every request. It names the route instead of
// the address, which can hold IDs and search terms.
func Observe() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		if !isProbe(c) {
			ctx, end := tracing.StartRequest(c.Request.Context(), propagation.HeaderCarrier(c.Request.Header), c.Request.Method)
			c.Request = c.Request.WithContext(ctx)
			defer func() { end(route(c), c.Writer.Status()) }()
		}
		c.Next()

		metrics.Request(c.Request.Method, route(c), c.Writer.Status(), time.Since(start))
		attrs := []slog.Attr{
			slog.String("method", c.Request.Method),
			slog.String("route", route(c)),
			slog.Int("status", c.Writer.Status()),
			slog.Int64("latency_ms", time.Since(start).Milliseconds()),
			slog.Int("bytes", max(c.Writer.Size(), 0)),
			slog.String("client_net", maskIP(c.ClientIP())),
		}
		slog.LogAttrs(c.Request.Context(), requestLevel(c), "request", append(attrs, logAttrs(c)...)...)
	}
}

func requestLevel(c *gin.Context) slog.Level {
	failed := c.Writer.Status() >= http.StatusInternalServerError
	switch {
	case isProbe(c) && failed:
		return slog.LevelWarn // expected while an instance starts or stops
	case isProbe(c):
		return slog.LevelDebug
	case failed:
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func isProbe(c *gin.Context) bool { return slices.Contains(probeRoutes, c.FullPath()) }

func route(c *gin.Context) string {
	if path := c.FullPath(); path != "" {
		return path
	}
	return unmatchedRoute
}

// AddLogAttrs adds details to the log line of the current request. Never pass
// anything a visitor wrote.
func AddLogAttrs(c *gin.Context, attrs ...slog.Attr) {
	c.Set(logAttrsKey, append(logAttrs(c), attrs...))
}

func logAttrs(c *gin.Context) []slog.Attr {
	value, _ := c.Get(logAttrsKey)
	attrs, _ := value.([]slog.Attr)
	return attrs
}
