package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestRequestID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.GET("/", RequestID(), func(c *gin.Context) { c.Status(http.StatusNoContent) })
	send := func(id string) string {
		request := httptest.NewRequest(http.MethodGet, "/", nil)
		request.Header.Set("X-Request-ID", id)
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, request)
		return recorder.Header().Get("X-Request-ID")
	}

	require.Equal(t, "web-1.2_3", send("web-1.2_3"))
	for _, id := range []string{"", "a b", "a\nb", "<script>", `{"x":1}`, strings.Repeat("a", 129)} {
		assigned := send(id)
		require.NotEqual(t, id, assigned)
		require.Regexp(t, requestIDPattern, assigned)
	}
}
