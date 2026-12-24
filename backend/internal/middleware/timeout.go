package middleware

import (
	"context"
	"time"

	"github.com/gin-gonic/gin"
)

// Timeout ends the request's context after limit. The handler still writes the
// response: queries and calls that use the context return an error, which it
// reports like any other.
func Timeout(limit time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), limit)
		defer cancel()
		c.Request = c.Request.WithContext(ctx)
		c.Next()
	}
}
