package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

func corsRequest(t *testing.T, method, origin string) *httptest.ResponseRecorder {
	t.Helper()
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(SecurityHeaders(), CORS([]string{"https://example.com"}, tenant.NewResolver(nil, false, nil)))
	router.GET("/resource", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	request := httptest.NewRequest(method, "/resource", nil)
	if origin != "" {
		request.Header.Set("Origin", origin)
	}
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	require.Contains(t, recorder.Header().Values("Vary"), "Origin")
	require.Empty(t, recorder.Header().Get("Access-Control-Allow-Credentials"))
	return recorder
}

func TestCORSAllowsOnlyExactOrigins(t *testing.T) {
	for _, origin := range []string{"https://example.com", "https://EXAMPLE.com:443"} {
		require.Equal(t, origin, corsRequest(t, http.MethodGet, origin).Header().Get("Access-Control-Allow-Origin"))
	}
	for _, origin := range []string{
		"", "null", "http://example.com", "https://example.com.evil", "https://evil-example.com",
		"https://sub.example.com", "https://example.com:8443", "https://example.com@evil.test",
	} {
		response := corsRequest(t, http.MethodGet, origin)
		require.Equal(t, http.StatusNoContent, response.Code)
		require.Empty(t, response.Header().Get("Access-Control-Allow-Origin"), origin)
	}
}

func TestCORSPreflight(t *testing.T) {
	allowed := corsRequest(t, http.MethodOptions, "https://example.com")
	require.Equal(t, http.StatusNoContent, allowed.Code)
	require.Contains(t, allowed.Header().Get("Access-Control-Allow-Headers"), "X-Visitor-Token")
	require.NotContains(t, allowed.Header().Get("Access-Control-Allow-Headers"), "Authorization", "browsers never call the admin API")

	refused := corsRequest(t, http.MethodOptions, "https://evil.test")
	require.Equal(t, http.StatusForbidden, refused.Code)
	require.Empty(t, refused.Header().Get("Access-Control-Allow-Methods"))
}

func TestSecurityHeaders(t *testing.T) {
	header := corsRequest(t, http.MethodGet, "").Header()
	require.Equal(t, "default-src 'none'; frame-ancestors 'none'", header.Get("Content-Security-Policy"))
	require.Equal(t, "nosniff", header.Get("X-Content-Type-Options"))
	require.Equal(t, "no-store", header.Get("Cache-Control"))
	require.Contains(t, header.Get("Strict-Transport-Security"), "max-age=")
}
