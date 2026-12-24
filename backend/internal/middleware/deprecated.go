package middleware

import (
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
)

// Deprecation announces that a route goes away. The rules are in
// docs/ADR/018-api-versioning.md.
type Deprecation struct {
	// Since is when the route was declared deprecated.
	Since time.Time
	// Sunset is when it may stop working: at least six months later.
	Sunset time.Time
	// Successor is the route to use instead, if there is one.
	Successor string
	// Docs explains what to do.
	Docs string
}

// Deprecated adds the headers of RFC 9745 (Deprecation) and RFC 8594 (Sunset) to
// every response of a route, so that clients notice without reading a changelog.
func Deprecated(d Deprecation) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Deprecation", "@"+strconv.FormatInt(d.Since.Unix(), 10))
		c.Header("Sunset", d.Sunset.UTC().Format("Mon, 02 Jan 2006 15:04:05 GMT"))
		if d.Docs != "" {
			c.Writer.Header().Add("Link", "<"+d.Docs+`>; rel="deprecation"; type="text/html"`)
		}
		if d.Successor != "" {
			c.Writer.Header().Add("Link", "<"+d.Successor+`>; rel="successor-version"`)
		}
		c.Next()
	}
}
