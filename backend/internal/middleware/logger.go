package middleware

import (
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	logAttrsKey    = "log_attrs"
	unmatchedRoute = "unmatched"
)

// probeRoutes are called every few seconds by machines.
var probeRoutes = []string{"/livez", "/readyz", "/healthz", "/metrics"}

// RequestLogger writes one line per request. It names the route instead of the
// address, which can hold IDs and search terms.
func RequestLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()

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
	switch {
	case c.Writer.Status() >= http.StatusInternalServerError:
		return slog.LevelError
	case slices.Contains(probeRoutes, c.FullPath()):
		return slog.LevelDebug
	default:
		return slog.LevelInfo
	}
}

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
