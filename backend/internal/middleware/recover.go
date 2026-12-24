package middleware

import (
	"log/slog"
	"net/http"
	"runtime/debug"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
)

// RecoverWithLog captures panics, logs stack traces, and returns HTTP 500.
func RecoverWithLog() gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			if r := recover(); r != nil {
				slog.Error("panic", "error", r, "stack", string(debug.Stack()), "request_id", c.GetString("request_id"))
				if c.Writer.Written() {
					// Too late for an error response, e.g. while streaming.
					c.Abort()
					return
				}
				httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
			}
		}()
		c.Next()
	}
}
