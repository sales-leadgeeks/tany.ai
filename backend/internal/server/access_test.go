package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// public lists every route that works without signing in. Adding one here is a
// decision about access, so a new route must not end up public by accident.
var public = map[string]bool{
	"GET /healthz": true, "GET /livez": true, "GET /readyz": true,
	"GET /api/v1/knowledge-base": true, "POST /api/v1/chat": true, "POST /api/v1/chat/stream": true, "POST /api/v1/leads": true,
	"POST /api/v1/chats": true, "GET /api/v1/chats": true, "GET /api/v1/chats/:id/messages": true,
	"PATCH /api/v1/chats/:id": true, "DELETE /api/v1/chats/:id": true,
	"POST /api/auth/login": true, "POST /api/auth/refresh": true, "POST /api/auth/logout": true,
}

func TestEveryOtherRouteNeedsTheRightAccount(t *testing.T) {
	gin.SetMode(gin.TestMode)
	database := testdb.New(t)
	cfg := testConfig(t)
	cfg.MetricsToken = "scrape-token-0123456789"
	server, err := New(database, cfg)
	require.NoError(t, err)
	user := uuid.New()
	database.MustExec(`INSERT INTO users (id, email, password_hash) VALUES ($1, 'editor@example.com', 'x')`, user)
	tokens, err := auth.NewTokenService(cfg.JWTSecret, cfg.AccessTokenTTL, cfg.RefreshTokenTTL)
	require.NoError(t, err)
	editor, err := tokens.GenerateAccessToken(auth.Subject{ID: user, Roles: []string{"editor"}})
	require.NoError(t, err)

	call := func(route gin.RouteInfo, token string) int {
		request := httptest.NewRequest(route.Method, strings.ReplaceAll(route.Path, ":id", uuid.NewString()), nil)
		if token != "" {
			request.Header.Set("Authorization", "Bearer "+token)
		}
		recorder := httptest.NewRecorder()
		server.engine.ServeHTTP(recorder, request)
		return recorder.Code
	}

	protected := 0
	for _, route := range server.engine.Routes() {
		name := route.Method + " " + route.Path
		if public[name] {
			continue
		}
		protected++
		require.Equal(t, http.StatusUnauthorized, call(route, ""), name)
		require.Equal(t, http.StatusUnauthorized, call(route, "x"+editor), name)
		switch {
		case strings.HasPrefix(route.Path, "/api/admin/"):
			require.Equal(t, http.StatusForbidden, call(route, editor), name)
		case name == "GET /metrics":
			// Its own token; the account of a person does not open it.
			require.Equal(t, http.StatusUnauthorized, call(route, editor), name)
			require.Equal(t, http.StatusOK, call(route, cfg.MetricsToken), name)
		default:
			require.True(t, strings.HasPrefix(route.Path, "/api/auth/"), "unexpected route %s", name)
		}
	}
	require.Greater(t, protected, 30)
}
