package auth

import (
	"net/http"

	"github.com/gin-gonic/gin"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
)

type changePasswordRequest struct {
	CurrentPassword string `json:"currentPassword" binding:"required,max=1024"`
	NewPassword     string `json:"newPassword" binding:"required,max=1024"`
}

// ChangePassword sets a new password after confirming the current one. It ends
// every session and starts a new one for this client.
func (h *Handler) ChangePassword(c *gin.Context) {
	claims, ok := middleware.GetClaims(c)
	if !ok {
		httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "authentication required", nil)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBodyBytes)
	var req changePasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid payload", nil)
		return
	}

	ctx := c.Request.Context()
	user, _, err := h.cfg.Users.GetByID(ctx, claims.UserID)
	if err != nil {
		internalError(c, "load user", err)
		return
	}
	rejectField := func(field, message string) {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid request payload", map[string]string{field: message})
	}
	if !h.checkPassword(c, user.Email, user, req.CurrentPassword, func() { rejectField("currentPassword", "is incorrect") }) {
		return
	}
	if req.NewPassword == req.CurrentPassword {
		rejectField("newPassword", "must differ from the current password")
		return
	}
	if problem := appauth.ValidateNewPassword(req.NewPassword, user.Email); problem != "" {
		rejectField("newPassword", problem)
		return
	}

	hash, err := appauth.HashPassword(req.NewPassword)
	if err != nil {
		internalError(c, "hash password", err)
		return
	}
	if err := h.cfg.Users.ChangePassword(ctx, user.ID, hash); err != nil {
		internalError(c, "change password", err)
		return
	}
	securityEvent(c, "password_changed", user.ID)

	// Reload for the new session version.
	user, roles, err := h.cfg.Users.GetByID(ctx, user.ID)
	if err != nil {
		internalError(c, "load user", err)
		return
	}
	h.startSession(c, user, roles)
}
