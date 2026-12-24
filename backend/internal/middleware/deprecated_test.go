package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestDeprecatedAnnouncesTheEnd(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.GET("/old", Deprecated(Deprecation{
		Since: time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC), Sunset: time.Date(2027, 7, 1, 7, 0, 0, 0, time.FixedZone("WIB", 7*3600)),
		Successor: "/new", Docs: "https://example.com/changes",
	}), func(c *gin.Context) { c.Status(http.StatusNoContent) })
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/old", nil))

	header := recorder.Header()
	require.Equal(t, http.StatusNoContent, recorder.Code)
	require.Equal(t, "@1798761600", header.Get("Deprecation"))
	require.Equal(t, "Thu, 01 Jul 2027 00:00:00 GMT", header.Get("Sunset"))
	require.Equal(t, []string{`<https://example.com/changes>; rel="deprecation"; type="text/html"`, `</new>; rel="successor-version"`}, header.Values("Link"))
}
