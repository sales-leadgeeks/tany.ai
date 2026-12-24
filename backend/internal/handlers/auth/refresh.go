package auth

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

// Refresh exchanges the refresh token cookie for a new one and returns a new
// access token.
func (h *Handler) Refresh(c *gin.Context) {
	ctx := c.Request.Context()
	current, err := c.Cookie(h.cfg.RefreshCookieName)
	if err != nil || current == "" {
		h.rejectRefresh(c)
		return
	}
	raw, next, err := h.newRefreshToken()
	if err != nil {
		internalError(c, "create refresh token", err)
		return
	}

	next, err = h.cfg.Users.RotateRefreshToken(ctx, appauth.HashRefreshToken(current), next,
		repos.RotationPolicy{Grace: refreshGrace, MaxSession: maxSessionAge})
	switch {
	case errors.Is(err, repos.ErrTokenReused):
		securityEvent(c, "refresh_token_reused", uuid.Nil)
		h.rejectRefresh(c)
		return
	case errors.Is(err, repos.ErrSessionEnded), errors.Is(err, repos.ErrNotFound):
		h.rejectRefresh(c)
		return
	case err != nil:
		internalError(c, "rotate refresh token", err)
		return
	}

	user, roles, err := h.cfg.Users.GetByID(ctx, next.UserID)
	if errors.Is(err, repos.ErrNotFound) {
		h.rejectRefresh(c)
		return
	}
	if err != nil {
		internalError(c, "load user", err)
		return
	}
	h.respondWithSession(c, user, roles, raw, next.ExpiresAt)
}

func (h *Handler) rejectRefresh(c *gin.Context) {
	appauth.ClearRefreshCookie(c, h.cfg.RefreshCookieName)
	httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "invalid refresh token", nil)
}
