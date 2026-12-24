package auth

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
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
	var req loginRequest
	if !httpapi.BindJSON(c, &req) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if wait := h.cfg.Limiter.Take(c.Request.Context(), h.cfg.LoginLimit, email+" "+middleware.ClientAddress(c)); wait > 0 {
		middleware.TooManyRequests(c, wait, "too many login attempts")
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
