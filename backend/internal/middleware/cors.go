package middleware

import (
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

const corsAllowedHeaders = "Content-Type, Authorization, X-Requested-With, X-Request-ID, X-Visitor-Token, X-Chat-Source"

// CORS adds Cross-Origin Resource Sharing headers to responses.
func CORS() gin.HandlerFunc {
	allowedOrigins := configuredOrigins()

	return func(c *gin.Context) {
		origin := c.Request.Header.Get("Origin")

		// For API clients and development tools that don't send Origin
		if origin == "" {
			c.Header("Access-Control-Allow-Origin", "*")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			c.Header("Access-Control-Allow-Headers", corsAllowedHeaders)
			c.Header("Access-Control-Max-Age", "43200") // 12 hours
			if c.Request.Method == http.MethodOptions {
				c.AbortWithStatus(http.StatusNoContent)
				return
			}
			c.Next()
			return
		}

		// Normalize and compare the complete origin. Prefix matching would allow
		// attacker-controlled hosts such as https://allowed.example.evil.
		normalizedOrigin, validOrigin := normalizeOrigin(origin)
		allowed := validOrigin && allowedOrigins[normalizedOrigin]

		if allowed {
			// Echo the validated header value so browsers receive the exact
			// origin serialization they sent, while comparison uses normalized
			// scheme/host/port values.
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Vary", "Origin")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			c.Header("Access-Control-Allow-Headers", corsAllowedHeaders)
			c.Header("Access-Control-Allow-Credentials", "true")
			c.Header("Access-Control-Expose-Headers", "Content-Length, X-Request-ID")
			c.Header("Access-Control-Max-Age", "43200") // 12 hours

			// Handle preflight requests
			if c.Request.Method == http.MethodOptions {
				c.AbortWithStatus(http.StatusNoContent)
				return
			}
		}

		c.Next()
	}
}

func configuredOrigins() map[string]bool {
	origins := []string{
		"http://localhost:3000",
		"http://127.0.0.1:3000",
	}
	if frontendOrigin := os.Getenv("FRONTEND_ORIGIN"); frontendOrigin != "" {
		origins = append(origins, strings.Split(frontendOrigin, ",")...)
	}

	allowed := make(map[string]bool, len(origins))
	for _, origin := range origins {
		if normalized, ok := normalizeOrigin(origin); ok {
			allowed[normalized] = true
		}
	}
	return allowed
}

func normalizeOrigin(raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", false
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" || parsed.User != nil {
		return "", false
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", false
	}
	if (parsed.Path != "" && parsed.Path != "/") || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", false
	}
	host := strings.ToLower(strings.TrimSuffix(parsed.Hostname(), "."))
	if host == "" {
		return "", false
	}
	port := parsed.Port()
	if port == "" {
		if scheme == "http" {
			port = "80"
		} else {
			port = "443"
		}
	}
	portNumber, err := strconv.Atoi(port)
	if err != nil || portNumber < 1 || portNumber > 65535 {
		return "", false
	}
	if (scheme == "http" && port == "80") || (scheme == "https" && port == "443") {
		// Keep the normalized representation stable regardless of whether the
		// default port was written in the Origin header.
		port = map[string]string{"http": "80", "https": "443"}[scheme]
	}
	return scheme + "://" + net.JoinHostPort(host, port), true
}
