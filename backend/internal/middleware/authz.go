package middleware

import (
	"net/http"
	"slices"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
)

// AuthzAdmin admits the admins of a tenant, whose data the request is limited to.
func AuthzAdmin() gin.HandlerFunc {
	return requireRole("admin access required", auth.RoleAdmin, auth.RoleTenantAdmin)
}

// AuthzInstallation admits those who run the installation, for what concerns every
// tenant: the tenants themselves, and AI models that somebody has to pay for.
func AuthzInstallation() gin.HandlerFunc {
	return requireRole("only an admin of the installation may do this", auth.RoleAdmin)
}

func requireRole(message string, accepted ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetClaims(c)
		if !ok {
			httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "authentication required", nil)
			return
		}
		if !slices.ContainsFunc(claims.Roles, func(role string) bool { return slices.Contains(accepted, role) }) {
			httpapi.RespondError(c, http.StatusForbidden, httpapi.ErrorCodeForbidden, message, nil)
			return
		}
		c.Next()
	}
}
