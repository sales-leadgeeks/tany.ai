// Package auth handles signing in and out, sessions and passwords.
package auth

import (
	"context"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

const (
	maxBodyBytes = 8 << 10

	// refreshGrace covers the parallel requests of one page load.
	refreshGrace = 30 * time.Second
	// maxSessionAge forces a new sign-in however active a session is.
	maxSessionAge = 30 * 24 * time.Hour
)

// TokenManager defines the token operations required by auth handlers.
type TokenManager interface {
	GenerateAccessToken(sub auth.Subject) (string, error)
	GenerateRefreshToken() (token string, hash string, expiresAt time.Time, err error)
}

// Throttle slows down password guessing against one account.
type Throttle interface {
	// Begin returns how long the caller has to wait, or 0 to go ahead.
	Begin(ctx context.Context, email string) (time.Duration, error)
	Succeed(ctx context.Context, email string) error
}

// Config lists the dependencies of Handler.
type Config struct {
	Users    repos.UserRepository
	Tokens   TokenManager
	Throttle Throttle
	// Limiter bounds sign-in attempts per account and address, before any
	// database or password work.
	Limiter           *auth.RateLimiter
	RefreshCookieName string
}

// Handler groups authentication related HTTP handlers.
type Handler struct {
	cfg Config
}

// NewHandler constructs an auth Handler.
func NewHandler(cfg Config) *Handler {
	return &Handler{cfg: cfg}
}

type authResponse struct {
	AccessToken string           `json:"accessToken"`
	User        dto.UserResponse `json:"user"`
}

// startSession signs the user in on this client and writes the response.
func (h *Handler) startSession(c *gin.Context, user models.User, roles []string) {
	raw, token, err := h.newRefreshToken()
	if err == nil {
		token.UserID, token.FamilyID, token.SessionStartedAt = user.ID, uuid.New(), time.Now().UTC()
		err = h.cfg.Users.CreateRefreshToken(c.Request.Context(), token)
	}
	if err != nil {
		internalError(c, "create session", err)
		return
	}
	h.respondWithSession(c, user, roles, raw, token.ExpiresAt)
}

func (h *Handler) newRefreshToken() (string, models.RefreshToken, error) {
	raw, hash, expiresAt, err := h.cfg.Tokens.GenerateRefreshToken()
	return raw, models.RefreshToken{ID: uuid.New(), TokenHash: hash, ExpiresAt: expiresAt.UTC()}, err
}

func (h *Handler) respondWithSession(c *gin.Context, user models.User, roles []string, refreshToken string, expiresAt time.Time) {
	accessToken, err := h.cfg.Tokens.GenerateAccessToken(auth.Subject{
		ID: user.ID, Email: user.Email, Roles: roles, SessionVersion: user.SessionVersion,
	})
	if err != nil {
		internalError(c, "sign access token", err)
		return
	}
	auth.SetRefreshCookie(c, h.cfg.RefreshCookieName, refreshToken, expiresAt)
	c.JSON(http.StatusOK, authResponse{AccessToken: accessToken, User: dto.NewUserResponse(user, roles)})
}

// checkPassword verifies a password against an account and responds when it is
// wrong or when there were too many attempts. user may be the zero value for an
// unknown account; the work and the response are the same then.
func (h *Handler) checkPassword(c *gin.Context, email string, user models.User, password string, wrong func()) bool {
	ctx := c.Request.Context()
	wait, err := h.cfg.Throttle.Begin(ctx, email)
	if err != nil {
		internalError(c, "login throttle", err)
		return false
	}
	if wait > 0 {
		securityEvent(c, "login_locked", user.ID)
		c.Header("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
		httpapi.RespondError(c, http.StatusTooManyRequests, httpapi.ErrorCodeTooManyRequests, "too many login attempts", nil)
		return false
	}

	hash := user.PasswordHash
	if hash == "" {
		hash = dummyPasswordHash
	}
	if err := auth.ComparePassword(hash, password); err != nil || user.PasswordHash == "" {
		if err != nil && err != auth.ErrInvalidPassword {
			internalError(c, "compare password", err)
			return false
		}
		securityEvent(c, "login_failed", user.ID)
		wrong()
		return false
	}
	if err := h.cfg.Throttle.Succeed(ctx, email); err != nil {
		slog.Warn("login_throttle_reset_failed", "error", err)
	}
	return true
}

// securityEvent logs something an operator may want to alert on. It never
// contains the email address or password that was entered.
func securityEvent(c *gin.Context, event string, user uuid.UUID) {
	attrs := []any{"event", event, "request_id", c.GetString("request_id")}
	if user != uuid.Nil {
		attrs = append(attrs, "user_id", user.String())
	}
	slog.Warn("security_event", attrs...)
}

func internalError(c *gin.Context, step string, err error) {
	slog.Error("auth_failed", "step", step, "error", err, "request_id", c.GetString("request_id"))
	httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
}
