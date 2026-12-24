package auth_test

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	appauth "github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
	"github.com/tanydotai/tanyai/backend/internal/server"
)

func init() {
	gin.SetMode(gin.TestMode)
}

func TestAdminRoutesRequireAuthentication(t *testing.T) {
	srv, _, cleanup := newTestServer(t)
	t.Cleanup(cleanup)

	req := httptest.NewRequest(http.MethodPost, "/api/admin/uploads", nil)
	rec := httptest.NewRecorder()

	srv.Engine().ServeHTTP(rec, req)

	require.Equal(t, http.StatusUnauthorized, rec.Code)
}

func TestAdminRoutesRejectNonAdmin(t *testing.T) {
	srv, tokenService, cleanup := newTestServer(t)
	t.Cleanup(cleanup)

	token, err := tokenService.GenerateAccessToken(appauth.Subject{
		ID:    uuid.New(),
		Email: "user@example.com",
		Roles: []string{"user"},
	})
	require.NoError(t, err)

	req := httptest.NewRequest(http.MethodPost, "/api/admin/uploads", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()

	srv.Engine().ServeHTTP(rec, req)

	require.Equal(t, http.StatusForbidden, rec.Code)
}

func TestAdminRoutesAllowAdmin(t *testing.T) {
	srv, tokenService, cleanup := newTestServer(t)
	t.Cleanup(cleanup)

	token, err := tokenService.GenerateAccessToken(appauth.Subject{
		ID:    uuid.New(),
		Email: "admin@example.com",
		Roles: []string{"admin"},
	})
	require.NoError(t, err)

	req := httptest.NewRequest(http.MethodPost, "/api/admin/uploads", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()

	srv.Engine().ServeHTTP(rec, req)

	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestServerDoesNotTrustForwardedClientIPByDefault(t *testing.T) {
	srv, _, cleanup := newTestServer(t)
	t.Cleanup(cleanup)

	srv.Engine().GET("/test-client-ip", func(c *gin.Context) {
		c.String(http.StatusOK, c.ClientIP())
	})
	req := httptest.NewRequest(http.MethodGet, "/test-client-ip", nil)
	req.RemoteAddr = "203.0.113.10:1234"
	req.Header.Set("X-Forwarded-For", "198.51.100.20")
	rec := httptest.NewRecorder()
	srv.Engine().ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "203.0.113.10", rec.Body.String())
}

func newTestServer(t *testing.T) (*server.Server, *appauth.TokenService, func()) {
	t.Helper()

	db, mock, err := sqlmock.New()
	require.NoError(t, err)

	dbx := sqlx.NewDb(db, "sqlmock")

	mock.ExpectQuery(regexp.QuoteMeta("SELECT value FROM embedding_config WHERE key = $1")).
		WithArgs("personalization").
		WillReturnError(sql.ErrNoRows)
	// Reached only by requests with a valid signature.
	mock.ExpectQuery(regexp.QuoteMeta("SELECT session_version FROM users WHERE id = $1")).
		WillReturnRows(sqlmock.NewRows([]string{"session_version"}).AddRow(0))

	cfg := config.Config{
		AppEnv:            "test",
		PostgresURL:       "postgres://localhost:5432/test",
		DBMaxOpenConns:    1,
		DBMaxIdleConns:    1,
		DBConnMaxLifetime: time.Minute,
		JWTSecret:         strings.Repeat("s", 64),
		AccessTokenTTL:    15 * time.Minute,
		RefreshTokenTTL:   7 * 24 * time.Hour,
		RefreshCookieName: "__Host-refresh",
		KnowledgeCacheTTL: time.Minute,
		ChatModel:         "mock-model",
		Limits: config.RateLimits{
			Login:       ratelimit.Per("login", 5, time.Minute, 10),
			Upload:      ratelimit.Per("upload", 10, time.Minute, 10),
			Knowledge:   ratelimit.Per("kb", 30, 5*time.Minute, 30),
			Chat:        ratelimit.Per("chat", 30, 5*time.Minute, 30),
			ChatVisitor: ratelimit.Per("visitor", 20, 5*time.Minute, 20),
		},
		Upload: config.UploadConfig{
			MaxBytes:    5 * 1024 * 1024,
			AllowedMIME: []string{"image/png", "image/jpeg", "image/webp", "image/svg+xml"},
			AllowSVG:    false,
		},
		Storage: config.StorageConfig{
			Driver: config.StorageDriverSupabase,
			Supabase: config.SupabaseConfig{
				URL:         "http://localhost",
				Bucket:      "test",
				ServiceRole: "test",
				PublicURL:   "http://localhost/storage/v1/object/public/test",
			},
		},
	}

	srv, err := server.New(dbx, cfg)
	require.NoError(t, err)

	tokenService, err := appauth.NewTokenService(cfg.JWTSecret, cfg.AccessTokenTTL, cfg.RefreshTokenTTL)
	require.NoError(t, err)

	cleanup := func() {
		db.Close()
	}
	return srv, tokenService, cleanup
}
