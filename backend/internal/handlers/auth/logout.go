package auth

import (
	"net/http"

	"github.com/gin-gonic/gin"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
)

// Logout ends the session of this client and clears its cookie.
func (h *Handler) Logout(c *gin.Context) {
	if token, err := c.Cookie(h.cfg.RefreshCookieName); err == nil && token != "" {
		if err := h.cfg.Users.EndSession(c.Request.Context(), appauth.HashRefreshToken(token)); err != nil {
			// Clearing the cookie would hide that the token still works.
			internalError(c, "end session", err)
			return
		}
	}
	appauth.ClearRefreshCookie(c, h.cfg.RefreshCookieName)
	c.Status(http.StatusNoContent)
}

// LogoutAll ends every session of the signed-in user, on every device. Access
// tokens stop working at once.
func (h *Handler) LogoutAll(c *gin.Context) {
	claims, ok := middleware.GetClaims(c)
	if !ok {
		httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "authentication required", nil)
		return
	}
	if err := h.cfg.Users.EndAllSessions(c.Request.Context(), claims.UserID); err != nil {
		internalError(c, "end all sessions", err)
		return
	}
	securityEvent(c, "logout_all", claims.UserID)
	appauth.ClearRefreshCookie(c, h.cfg.RefreshCookieName)
	c.Status(http.StatusNoContent)
}
