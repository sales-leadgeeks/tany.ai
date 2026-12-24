package middleware

import (
	"net/http"
	"slices"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// CORS lets browsers on the given origins, and on the sites of the tenants, use the
// public endpoints. Cookies and
// the Authorization header are deliberately not allowed: only the web server
// calls the endpoints that need them, and it is not subject to CORS.
func CORS(origins []string, tenants *tenant.Resolver) gin.HandlerFunc {
	return func(c *gin.Context) {
		// Responses differ by origin, so a shared cache must keep them apart.
		c.Writer.Header().Add("Vary", "Origin")
		origin := c.GetHeader("Origin")
		normalized, err := config.NormalizeOrigin(origin)
		allowed := err == nil && (slices.Contains(origins, normalized) || tenants.Allows(c.Request.Context(), normalized))
		if allowed {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Expose-Headers", "Retry-After, X-Request-ID")
		}

		if c.Request.Method != http.MethodOptions {
			c.Next()
			return
		}
		if !allowed {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
		c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE")
		c.Header("Access-Control-Allow-Headers", "Content-Type, X-Visitor-Token, X-Chat-Source, X-Request-ID")
		c.Header("Access-Control-Max-Age", "7200")
		c.AbortWithStatus(http.StatusNoContent)
	}
}
