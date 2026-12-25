package auth_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	authhandlers "github.com/tanydotai/tanyai/backend/internal/handlers/auth"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
	"golang.org/x/crypto/bcrypt"
)

const (
	cookieName = "__Host-refresh"
	email      = "admin@example.com"
	password   = "kuda baterai jepit"
)

func init() {
	gin.SetMode(gin.TestMode)
}

// api is the auth API on a real database, called like a client would.
type api struct {
	t      *testing.T
	db     *sqlx.DB
	router *gin.Engine
	userID uuid.UUID
}

func newAPI(t *testing.T, attempts int) *api {
	a := &api{t: t, db: testdb.New(t), userID: uuid.New(), router: gin.New()}
	// The real cost takes seconds per attempt under the race detector.
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.MinCost)
	require.NoError(t, err)
	a.db.MustExec(`INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)`, a.userID, email, string(hash))
	a.db.MustExec(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin')`, a.userID)

	tokens, err := appauth.NewTokenService(strings.Repeat("a", 64), 15*time.Minute, 7*24*time.Hour)
	require.NoError(t, err)
	users := repos.NewUserRepository(a.db)
	h := authhandlers.NewHandler(authhandlers.Config{
		Users: users, Tokens: tokens, Throttle: repos.NewLoginThrottle(a.db), RefreshCookieName: cookieName,
		Limiter: ratelimit.New(ratelimit.NewMemory(), "secret"), LoginLimit: ratelimit.Per("login", 1, time.Minute, attempts),
	})
	authn := middleware.Authn(tokens, users)
	a.router.POST("/login", h.Login)
	a.router.POST("/refresh", h.Refresh)
	a.router.POST("/logout", h.Logout)
	a.router.POST("/logout-all", authn, h.LogoutAll)
	a.router.POST("/password", authn, h.ChangePassword)
	a.router.GET("/me", authn, func(c *gin.Context) { c.Status(http.StatusOK) })
	return a
}

// session is what a client keeps after signing in.
type session struct {
	access  string
	refresh string
}

type reply struct {
	*httptest.ResponseRecorder
	t *testing.T
}

func (r reply) cookie() *http.Cookie {
	for _, cookie := range r.Result().Cookies() {
		if cookie.Name == cookieName {
			return cookie
		}
	}
	r.t.Fatalf("no %s cookie in the response", cookieName)
	return nil
}

func (r reply) session() session {
	require.Equal(r.t, http.StatusOK, r.Code, r.Body.String())
	var body struct {
		AccessToken string `json:"accessToken"`
	}
	require.NoError(r.t, json.Unmarshal(r.Body.Bytes(), &body))
	require.NotEmpty(r.t, body.AccessToken)
	return session{access: body.AccessToken, refresh: r.cookie().Value}
}

func (r reply) details() map[string]string {
	var body struct {
		Error struct {
			Details map[string]string `json:"details"`
		} `json:"error"`
	}
	require.NoError(r.t, json.Unmarshal(r.Body.Bytes(), &body))
	return body.Error.Details
}

func (a *api) call(method, path string, s session, body map[string]string) reply {
	a.t.Helper()
	payload, err := json.Marshal(body)
	require.NoError(a.t, err)
	req := httptest.NewRequest(method, path, strings.NewReader(string(payload)))
	req.Header.Set("Content-Type", "application/json")
	if s.access != "" {
		req.Header.Set("Authorization", "Bearer "+s.access)
	}
	if s.refresh != "" {
		req.AddCookie(&http.Cookie{Name: cookieName, Value: s.refresh})
	}
	rec := httptest.NewRecorder()
	a.router.ServeHTTP(rec, req)
	return reply{rec, a.t}
}

func (a *api) login(pass string) reply {
	return a.call(http.MethodPost, "/login", session{}, map[string]string{"email": email, "password": pass})
}

func TestLoginSuccess(t *testing.T) {
	a := newAPI(t, 1000)
	r := a.call(http.MethodPost, "/login", session{}, map[string]string{"email": " Admin@Example.com", "password": password})
	require.Equal(t, http.StatusBadRequest, r.Code, "surrounding spaces are not a valid address")

	r = a.call(http.MethodPost, "/login", session{}, map[string]string{"email": "Admin@Example.com", "password": password})
	s := r.session()
	var body struct {
		User struct {
			Email string   `json:"email"`
			Roles []string `json:"roles"`
		} `json:"user"`
	}
	require.NoError(t, json.Unmarshal(r.Body.Bytes(), &body))
	require.Equal(t, email, body.User.Email)
	require.Equal(t, []string{"admin"}, body.User.Roles)

	cookie := r.cookie()
	require.True(t, cookie.HttpOnly)
	require.True(t, cookie.Secure)
	require.Equal(t, http.SameSiteLaxMode, cookie.SameSite)
	require.Equal(t, "/", cookie.Path)
	require.Empty(t, cookie.Domain)

	require.Equal(t, http.StatusOK, a.call(http.MethodGet, "/me", s, nil).Code)
}

func TestLoginInvalidCredentials(t *testing.T) {
	a := newAPI(t, 1000)
	wrong := a.login("wrong")
	require.Equal(t, http.StatusUnauthorized, wrong.Code)
	require.Empty(t, wrong.Result().Cookies())

	// The answer must not reveal whether an account exists.
	unknown := a.call(http.MethodPost, "/login", session{}, map[string]string{"email": "nobody@example.com", "password": password})
	require.Equal(t, http.StatusUnauthorized, unknown.Code)
	require.Equal(t, wrong.Body.String(), unknown.Body.String())
	dummy := a.call(http.MethodPost, "/login", session{}, map[string]string{"email": "nobody@example.com", "password": "dummy-padding-password"})
	require.Equal(t, http.StatusUnauthorized, dummy.Code)
}

func TestLoginRateLimited(t *testing.T) {
	a := newAPI(t, 1)
	require.Equal(t, http.StatusOK, a.login(password).Code)
	require.Equal(t, http.StatusTooManyRequests, a.login(password).Code)
}

func TestLoginLocksTheAccountAfterRepeatedFailures(t *testing.T) {
	a := newAPI(t, 1000)
	for range 4 {
		require.Equal(t, http.StatusUnauthorized, a.login("wrong").Code)
	}
	a.login(password).session() // a success starts the count again
	for range 5 {
		require.Equal(t, http.StatusUnauthorized, a.login("wrong").Code)
	}
	locked := a.login(password)
	require.Equal(t, http.StatusTooManyRequests, locked.Code)
	wait, err := strconv.Atoi(locked.Header().Get("Retry-After"))
	require.NoError(t, err)
	require.InDelta(t, 30, wait, 10)

	a.db.MustExec(`UPDATE login_throttle SET locked_until = NOW()`)
	a.login(password).session()
}

func TestRefreshRotatesTheSession(t *testing.T) {
	a := newAPI(t, 1000)
	first := a.login(password).session()
	second := a.call(http.MethodPost, "/refresh", first, nil).session()
	require.NotEqual(t, first.refresh, second.refresh)
	require.Equal(t, http.StatusOK, a.call(http.MethodGet, "/me", second, nil).Code)

	for _, token := range []string{"", "unknown"} {
		require.Equal(t, http.StatusUnauthorized, a.call(http.MethodPost, "/refresh", session{refresh: token}, nil).Code)
	}
}

func TestRefreshReuseEndsTheSession(t *testing.T) {
	a := newAPI(t, 1000)
	stolen := a.login(password).session()
	current := a.call(http.MethodPost, "/refresh", stolen, nil).session()
	a.db.MustExec(`UPDATE refresh_tokens SET rotated_at = rotated_at - INTERVAL '1 minute'`)

	reused := a.call(http.MethodPost, "/refresh", stolen, nil)
	require.Equal(t, http.StatusUnauthorized, reused.Code)
	require.Empty(t, reused.cookie().Value)
	require.Equal(t, http.StatusUnauthorized, a.call(http.MethodPost, "/refresh", current, nil).Code)
}

func TestLogoutEndsOneSession(t *testing.T) {
	a := newAPI(t, 1000)
	laptop, phone := a.login(password).session(), a.login(password).session()

	r := a.call(http.MethodPost, "/logout", laptop, nil)
	require.Equal(t, http.StatusNoContent, r.Code)
	require.Empty(t, r.cookie().Value)
	require.Equal(t, -1, r.cookie().MaxAge)
	require.Equal(t, http.StatusUnauthorized, a.call(http.MethodPost, "/refresh", laptop, nil).Code)
	a.call(http.MethodPost, "/refresh", phone, nil).session()

	require.Equal(t, http.StatusNoContent, a.call(http.MethodPost, "/logout", session{}, nil).Code)
}

func TestLogoutAllEndsEverySessionAtOnce(t *testing.T) {
	a := newAPI(t, 1000)
	laptop, phone := a.login(password).session(), a.login(password).session()
	require.Equal(t, http.StatusUnauthorized, a.call(http.MethodPost, "/logout-all", session{}, nil).Code)

	require.Equal(t, http.StatusNoContent, a.call(http.MethodPost, "/logout-all", laptop, nil).Code)
	for _, s := range []session{laptop, phone} {
		require.Equal(t, http.StatusUnauthorized, a.call(http.MethodGet, "/me", s, nil).Code, "access tokens stop working too")
		require.Equal(t, http.StatusUnauthorized, a.call(http.MethodPost, "/refresh", s, nil).Code)
	}
	require.Equal(t, http.StatusOK, a.call(http.MethodGet, "/me", a.login(password).session(), nil).Code)
}

func TestChangePassword(t *testing.T) {
	a := newAPI(t, 1000)
	laptop, phone := a.login(password).session(), a.login(password).session()
	change := func(s session, current, next string) reply {
		return a.call(http.MethodPost, "/password", s, map[string]string{"currentPassword": current, "newPassword": next})
	}
	const next = "gajah payung menari"

	require.Equal(t, http.StatusUnauthorized, change(session{}, password, next).Code)
	require.Equal(t, map[string]string{"currentPassword": "is incorrect"}, change(laptop, "wrong", next).details())
	require.Equal(t, map[string]string{"newPassword": "must be at least 12 characters"}, change(laptop, password, "short").details())
	require.Equal(t, map[string]string{"newPassword": "must differ from the current password"}, change(laptop, password, password).details())
	require.Equal(t, http.StatusOK, a.call(http.MethodGet, "/me", phone, nil).Code)

	renewed := change(laptop, password, next).session()
	require.Equal(t, http.StatusOK, a.call(http.MethodGet, "/me", renewed, nil).Code)
	a.call(http.MethodPost, "/refresh", renewed, nil).session()
	require.Equal(t, http.StatusUnauthorized, a.call(http.MethodGet, "/me", phone, nil).Code)
	require.Equal(t, http.StatusUnauthorized, a.login(password).Code)
	a.login(next).session()
}

func TestChangePasswordLimitsGuesses(t *testing.T) {
	a := newAPI(t, 1000)
	s := a.login(password).session()
	guess := func() int {
		return a.call(http.MethodPost, "/password", s, map[string]string{"currentPassword": "wrong", "newPassword": "gajah payung menari"}).Code
	}
	for range 5 {
		require.Equal(t, http.StatusBadRequest, guess())
	}
	require.Equal(t, http.StatusTooManyRequests, guess(), "a stolen session cannot be used to guess the password")
}

func TestInvalidRequests(t *testing.T) {
	a := newAPI(t, 1000)
	s := a.login(password).session()
	for _, path := range []string{"/login", "/password"} {
		require.Equal(t, http.StatusBadRequest, a.call(http.MethodPost, path, s, map[string]string{}).Code, path)
	}
}

// Without the database nobody can sign in, and nobody is signed out by mistake.
func TestTheDatabaseIsAway(t *testing.T) {
	a := newAPI(t, 1000)
	s := a.login(password).session()
	require.NoError(t, a.db.Close())
	for path, body := range map[string]map[string]string{
		"/login":      {"email": email, "password": password},
		"/refresh":    nil,
		"/logout":     nil,
		"/logout-all": nil,
		"/password":   {"currentPassword": password, "newPassword": "gajah payung menari"},
	} {
		r := a.call(http.MethodPost, path, s, body)
		require.GreaterOrEqual(t, r.Code, http.StatusInternalServerError, path)
		require.Empty(t, r.Result().Cookies(), "%s must not remove a session that still exists", path)
		require.NotContains(t, r.Body.String(), "sql", path)
	}
}

func TestADeletedAccountCannotRefresh(t *testing.T) {
	a := newAPI(t, 1000)
	s := a.login(password).session()
	a.db.MustExec(`DELETE FROM users`)
	require.Equal(t, http.StatusUnauthorized, a.call(http.MethodPost, "/refresh", s, nil).Code)
	require.Equal(t, http.StatusUnauthorized, a.call(http.MethodGet, "/me", s, nil).Code)
}

// Signing in must not half succeed: without a stored session there is no token.
func TestSessionsCannotBeStored(t *testing.T) {
	a := newAPI(t, 1000)
	s := a.login(password).session()
	a.db.MustExec(`ALTER TABLE refresh_tokens RENAME TO missing`)
	for path, body := range map[string]map[string]string{
		"/login":      {"email": email, "password": password},
		"/logout-all": nil,
		"/password":   {"currentPassword": password, "newPassword": "gajah payung menari"},
	} {
		r := a.call(http.MethodPost, path, s, body)
		require.Equal(t, http.StatusInternalServerError, r.Code, path)
		require.NotContains(t, r.Body.String(), "accessToken", path)
	}
	a.db.MustExec(`ALTER TABLE missing RENAME TO refresh_tokens`)
	a.login(password).session() // the password is still the old one
}

func TestADamagedPasswordHashIsAnErrorAndNotAWrongPassword(t *testing.T) {
	a := newAPI(t, 1000)
	a.db.MustExec(`UPDATE users SET password_hash = 'damaged'`)
	require.Equal(t, http.StatusInternalServerError, a.login(password).Code)
}
