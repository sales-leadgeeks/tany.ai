package auth

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

// Compared against when the account does not exist, so that takes as long as a
// wrong password does.
var dummyPasswordHash = func() string {
	hash, err := appauth.HashPassword("dummy-padding-password")
	if err != nil {
		panic(err)
	}
	return hash
}()

type loginRequest struct {
	Email    string `json:"email" binding:"required,email,max=254"`
	Password string `json:"password" binding:"required,max=1024"`
}

// Login authenticates a user with email and password.
func (h *Handler) Login(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBodyBytes)
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid payload", nil)
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if !h.cfg.Limiter.Allow(email + ":" + c.ClientIP()) {
		httpapi.RespondError(c, http.StatusTooManyRequests, httpapi.ErrorCodeTooManyRequests, "too many login attempts", nil)
		return
	}

	user, roles, err := h.cfg.Users.GetByEmail(c.Request.Context(), email)
	if err != nil && !errors.Is(err, repos.ErrNotFound) {
		internalError(c, "load user", err)
		return
	}
	ok := h.checkPassword(c, email, user, req.Password, func() {
		httpapi.RespondError(c, http.StatusUnauthorized, httpapi.ErrorCodeUnauthorized, "invalid credentials", nil)
	})
	if ok {
		h.startSession(c, user, roles)
	}
}
