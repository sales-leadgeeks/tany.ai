package middleware

import (
	"regexp"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/requestid"
)

// requestIDPattern keeps client-supplied IDs harmless in logs, headers and the
// tools that search them.
var requestIDPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,128}$`)

// RequestID assigns a request identifier and passes it on to handlers and
// providers. A client may supply its own.
func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.GetHeader("X-Request-ID")
		if !requestIDPattern.MatchString(id) {
			id = requestid.New()
		}

		c.Set("request_id", id)
		c.Header("X-Request-ID", id)
		c.Request = c.Request.WithContext(requestid.WithContext(c.Request.Context(), id))
		c.Next()
	}
}
