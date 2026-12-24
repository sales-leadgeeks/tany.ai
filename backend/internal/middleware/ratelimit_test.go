package middleware

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
)

type hit struct{ remote, forwarded string }

// limited sends requests to an endpoint that allows one per client, and returns
// the status codes.
func limited(t *testing.T, trusted []string, hits ...hit) []int {
	t.Helper()
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.RemoteIPHeaders = []string{"X-Forwarded-For"}
	require.NoError(t, engine.SetTrustedProxies(trusted))
	limiter := ratelimit.New(ratelimit.NewMemory(), "secret")
	engine.GET("/", RateLimit(limiter, ratelimit.Per("test", 1, time.Minute, 1), ClientAddress), func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	var codes []int
	for _, h := range hits {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr = h.remote
		if h.forwarded != "" {
			req.Header.Set("X-Forwarded-For", h.forwarded)
		}
		req.Header.Set("X-Real-IP", "192.0.2."+strconv.Itoa(len(codes)))
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		codes = append(codes, rec.Code)
		if rec.Code == http.StatusTooManyRequests {
			require.NotEmpty(t, rec.Header().Get("Retry-After"))
		}
	}
	return codes
}

func TestRateLimitIgnoresForwardedAddressesWithoutTrustedProxies(t *testing.T) {
	require.Equal(t, []int{204, 429}, limited(t, nil,
		hit{"203.0.113.10:1", "198.51.100.20"}, hit{"203.0.113.10:2", "198.51.100.21"}))
}

func TestRateLimitTellsClientsApartBehindATrustedProxy(t *testing.T) {
	require.Equal(t, []int{204, 204, 429}, limited(t, []string{"10.0.0.0/8"},
		hit{"10.0.0.5:1", "198.51.100.20"}, hit{"10.0.0.5:1", "198.51.100.21"},
		// The proxy appends the real address after whatever the client sent.
		hit{"10.0.0.5:1", "1.2.3.4, 198.51.100.21"}))
	require.Equal(t, []int{204, 429}, limited(t, []string{"10.0.0.0/8"},
		hit{"203.0.113.10:1", "198.51.100.20"}, hit{"203.0.113.10:1", "198.51.100.21"}), "a client outside the proxy network is not believed")
}

func TestRateLimitTreatsAnIPv6NetworkAsOneClient(t *testing.T) {
	require.Equal(t, []int{204, 429, 204}, limited(t, nil,
		hit{"[2001:db8:1:1::1]:1", ""}, hit{"[2001:db8:1:1:ffff::2]:1", ""}, hit{"[2001:db8:1:2::1]:1", ""}))
}

func TestRateLimitSkipsAnonymousKeys(t *testing.T) {
	engine := gin.New()
	limiter := ratelimit.New(ratelimit.NewMemory(), "secret")
	nobody := func(*gin.Context) string { return "" }
	engine.GET("/", RateLimit(limiter, ratelimit.Per("test", 1, time.Hour, 1), nobody), func(c *gin.Context) { c.Status(http.StatusNoContent) })
	for range 3 {
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
		require.Equal(t, http.StatusNoContent, rec.Code)
	}
}
