package middleware

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// Tenant makes a public request act for the tenant whose site it comes from.
func Tenant(resolver *tenant.Resolver) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := resolver.Resolve(c.Request)
		switch {
		case errors.Is(err, tenant.ErrUnknown):
			httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "unknown site", nil)
			return
		case err != nil:
			slog.ErrorContext(c.Request.Context(), "tenant_lookup_failed", "error", err)
			httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
			return
		}
		c.Request = c.Request.WithContext(tenant.With(c.Request.Context(), id))
		c.Next()
	}
}
