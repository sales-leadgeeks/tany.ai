package middleware

import (
	"math"
	"net/http"
	"net/netip"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// RateLimit applies a rule to a client. key returns who the client is; an empty
// key is not limited.
func RateLimit(limiter *ratelimit.Limiter, rule ratelimit.Rule, key func(*gin.Context) string) gin.HandlerFunc {
	return func(c *gin.Context) {
		client := key(c)
		if client == "" {
			c.Next()
			return
		}
		if wait := limiter.Take(c.Request.Context(), rule, client); wait > 0 {
			TooManyRequests(c, wait, "too many requests")
			return
		}
		c.Next()
	}
}

// TooManyRequests refuses a request and says when to try again.
func TooManyRequests(c *gin.Context, wait time.Duration, message string) {
	c.Header("Retry-After", strconv.Itoa(max(1, int(math.Ceil(wait.Seconds())))))
	httpapi.RespondError(c, http.StatusTooManyRequests, httpapi.ErrorCodeTooManyRequests, message, nil)
}

// SiteAndAddress identifies a client by the site it is on and its address. The web
// server loads the pages of all sites from one address; without the site, a busy one
// would use up the limit of the others. It needs Tenant to run before.
func SiteAndAddress(c *gin.Context) string {
	return tenant.ID(c.Request.Context()).String() + " " + ClientAddress(c)
}

// ClientAddress identifies a client by its address. An IPv6 customer controls a
// whole /64 network, so all of it counts as one client.
func ClientAddress(c *gin.Context) string {
	addr, err := netip.ParseAddr(c.ClientIP())
	if err != nil {
		return "unknown"
	}
	addr = addr.Unmap().WithZone("")
	if addr.Is4() {
		return addr.String()
	}
	prefix, _ := addr.Prefix(64)
	return prefix.String()
}
