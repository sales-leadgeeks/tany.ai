package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

func init() {
	gin.SetMode(gin.TestMode)
}

// sessionVersion answers with the same version for every user; -1 means the user
// does not exist.
type sessionVersion int

func (v sessionVersion) SessionState(context.Context, uuid.UUID) (repos.SessionState, error) {
	if v < 0 {
		return repos.SessionState{}, repos.ErrNotFound
	}
	return repos.SessionState{Version: int(v), TenantID: tenantOfUser}, nil
}

var tenantOfUser = uuid.New()

func TestAuthnChecksSessionVersion(t *testing.T) {
	tokenService, err := appauth.NewTokenService(strings.Repeat("v", 64), time.Minute, time.Hour)
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	token, err := tokenService.GenerateAccessToken(appauth.Subject{ID: uuid.New(), Email: "user@example.com", SessionVersion: 3})
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}
	for name, tc := range map[string]struct {
		current sessionVersion
		want    int
	}{
		"current":      {3, http.StatusOK},
		"ended":        {4, http.StatusUnauthorized},
		"user deleted": {-1, http.StatusUnauthorized},
	} {
		t.Run(name, func(t *testing.T) {
			router := gin.New()
			router.GET("/admin", Authn(tokenService, tc.current), func(c *gin.Context) { c.Status(http.StatusOK) })
			req := httptest.NewRequest(http.MethodGet, "/admin", nil)
			req.Header.Set("Authorization", "Bearer "+token)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("got %d, want %d", rec.Code, tc.want)
			}
		})
	}
}

func TestAuthnMissingToken(t *testing.T) {
	tokenService, err := appauth.NewTokenService(strings.Repeat("m", 64), time.Minute, time.Hour)
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	router := gin.New()
	router.GET("/admin", Authn(tokenService, sessionVersion(0)), func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestAuthnInvalidToken(t *testing.T) {
	tokenService, err := appauth.NewTokenService(strings.Repeat("n", 64), time.Minute, time.Hour)
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	router := gin.New()
	router.GET("/admin", Authn(tokenService, sessionVersion(0)), func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	req.Header.Set("Authorization", "Bearer invalid")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestAuthnExpiredToken(t *testing.T) {
	tokenService, err := appauth.NewTokenService(strings.Repeat("o", 64), time.Second, time.Hour)
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	base := time.Now()
	tokenService.SetClock(func() time.Time { return base })
	token, err := tokenService.GenerateAccessToken(appauth.Subject{ID: uuid.New(), Email: "user@example.com"})
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}
	tokenService.SetClock(func() time.Time { return base.Add(appauth.ClockSkew + 2*time.Second) })

	router := gin.New()
	router.GET("/admin", Authn(tokenService, sessionVersion(0)), func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestAuthzAdminRejectsNonAdmin(t *testing.T) {
	tokenService, err := appauth.NewTokenService(strings.Repeat("p", 64), time.Minute, time.Hour)
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	token, err := tokenService.GenerateAccessToken(appauth.Subject{ID: uuid.New(), Email: "user@example.com", Roles: []string{"user"}})
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}

	router := gin.New()
	router.GET("/admin", Authn(tokenService, sessionVersion(0)), AuthzAdmin(), func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", rec.Code)
	}
}

func TestAuthzAdminAllowsAdmin(t *testing.T) {
	tokenService, err := appauth.NewTokenService(strings.Repeat("q", 64), time.Minute, time.Hour)
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	token, err := tokenService.GenerateAccessToken(appauth.Subject{ID: uuid.New(), Email: "admin@example.com", Roles: []string{"admin"}})
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}

	router := gin.New()
	router.GET("/admin", Authn(tokenService, sessionVersion(0)), AuthzAdmin(), func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
}
