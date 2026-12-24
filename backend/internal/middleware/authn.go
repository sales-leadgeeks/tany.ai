package middleware

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

const contextClaimsKey = "auth.claims"

// AccessTokenValidator defines the behaviour required to validate access tokens.
type AccessTokenValidator interface {
	ValidateAccessToken(token string) (*auth.Claims, error)
}

// SessionVersions tells which access tokens of a user are still accepted.
type SessionVersions interface {
	SessionVersion(ctx context.Context, userID uuid.UUID) (int, error)
}

// Authn enforces JWT-based authentication on protected routes. Besides the
// signature it compares the token's session version with the database, so
// "log out everywhere" and a password change take effect at once.
func Authn(validator AccessTokenValidator, sessions SessionVersions) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if header == "" {
			httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "authentication required", nil)
			return
		}

		parts := strings.Fields(header)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "invalid authorization header", nil)
			return
		}

		token := strings.TrimSpace(parts[1])
		if token == "" {
			httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "invalid authorization header", nil)
			return
		}

		claims, err := validator.ValidateAccessToken(token)
		if err != nil {
			httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "invalid or expired token", nil)
			return
		}
		version, err := sessions.SessionVersion(c.Request.Context(), claims.UserID)
		if err != nil && !errors.Is(err, repos.ErrNotFound) {
			slog.ErrorContext(c.Request.Context(), "session_check_failed", "error", err)
			httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
			return
		}
		if err != nil || version != claims.SessionVersion {
			httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "invalid or expired token", nil)
			return
		}

		c.Set(contextClaimsKey, claims)
		c.Next()
	}
}

// GetClaims retrieves access token claims from context.
func GetClaims(c *gin.Context) (*auth.Claims, bool) {
	value, ok := c.Get(contextClaimsKey)
	if !ok {
		return nil, false
	}
	claims, ok := value.(*auth.Claims)
	return claims, ok
}
