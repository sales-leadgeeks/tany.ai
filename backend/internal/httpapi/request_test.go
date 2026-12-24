package httpapi_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
)

type payload struct {
	Name     string   `json:"name" binding:"required,min=2,max=5"`
	Email    string   `json:"email" binding:"omitempty,email"`
	URL      string   `json:"site_url" binding:"omitempty,http_url"`
	Currency string   `json:"currency" binding:"omitempty,currency_code"`
	Tags     []string `json:"tags" binding:"omitempty,max=2,dive,min=1,max=3"`
	Price    *float64 `json:"price" binding:"omitempty,min=0,max=100"`
}

func (p *payload) Normalize() { p.Name = strings.TrimSpace(p.Name) }

func bind(t *testing.T, target func() any, body string) (int, map[string]string) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	if httpapi.BindJSON(c, target()) {
		return http.StatusOK, nil
	}
	var response struct {
		Error struct {
			Details map[string]string `json:"details"`
		} `json:"error"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response), rec.Body.String())
	return rec.Code, response.Error.Details
}

func TestBindJSONExplainsWhatIsWrong(t *testing.T) {
	tests := []struct {
		name, body string
		want       map[string]string
	}{
		{"valid", `{"name":" Budi ","email":"a@b.co","site_url":"https://a.co","currency":"IDR","tags":["a"],"price":0}`, nil},
		{"missing", `{}`, map[string]string{"name": "is required"}},
		{"only spaces", `{"name":"    "}`, map[string]string{"name": "is required"}},
		{"length", `{"name":"a"}`, map[string]string{"name": "must be at least 2 characters"}},
		{"counts characters, not bytes", `{"name":"éééééé"}`, map[string]string{"name": "must be at most 5 characters"}},
		{"formats", `{"name":"Budi","email":"x","currency":"rp"}`, map[string]string{"email": "must be a valid email address", "currency": "must be a three-letter currency code"}},
		{"script URL", `{"name":"Budi","site_url":"javascript:alert(1)"}`, map[string]string{"site_url": "must be a valid URL"}},
		{"list length", `{"name":"Budi","tags":["a","b","c"]}`, map[string]string{"tags": "must be at most 2 items"}},
		{"list item", `{"name":"Budi","tags":["long"]}`, map[string]string{"tags": "must be at most 3 characters"}},
		{"number", `{"name":"Budi","price":-1}`, map[string]string{"price": "must be at least 0"}},
		{"type", `{"name":5}`, map[string]string{"name": "has the wrong type"}},
		{"empty body", ``, map[string]string{"body": "is required"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			status, details := bind(t, func() any { return &payload{} }, tc.body)
			require.Equal(t, tc.want, details)
			if tc.want == nil {
				require.Equal(t, http.StatusOK, status)
			} else {
				require.Equal(t, http.StatusBadRequest, status)
			}
		})
	}
}

func TestBindJSONRejectsMalformedAndOversizedBodies(t *testing.T) {
	target := func() any { return &payload{} }
	for _, body := range []string{`{"name":`, `{"name":"Budi"} {"name":"Budi"}`, `null garbage`} {
		status, details := bind(t, target, body)
		require.Equal(t, http.StatusBadRequest, status, body)
		require.Empty(t, details, "parser errors are not shown")
	}
	status, _ := bind(t, target, `{"name":"`+strings.Repeat("a", httpapi.MaxJSONBytes)+`"}`)
	require.Equal(t, http.StatusRequestEntityTooLarge, status)
}

func TestBindJSONRequiresJSON(t *testing.T) {
	for contentType, want := range map[string]bool{
		"": true, "application/json": true, "application/json; charset=utf-8": true,
		"text/plain": false, "application/x-www-form-urlencoded": false, "multipart/form-data; boundary=x": false,
	} {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"name":"Budi"}`))
		c.Request.Header.Set("Content-Type", contentType)
		require.Equal(t, want, httpapi.BindJSON(c, &payload{}), contentType)
		if !want {
			require.Equal(t, http.StatusUnsupportedMediaType, rec.Code)
		}
	}
}

func TestBindJSONValidatesListItems(t *testing.T) {
	_, details := bind(t, func() any { return &[]payload{} }, `[{"name":"Budi"},{"name":"a"}]`)
	require.Equal(t, map[string]string{"name": "must be at least 2 characters"}, details)
}

func TestPageClampsTheRange(t *testing.T) {
	for query, want := range map[string][2]int{
		"":                                  {1, 20},
		"page=3&limit=50":                   {3, 50},
		"page=0&limit=-5":                   {1, 20},
		"page=x&limit=1000":                 {1, 100},
		"page=9223372036854775807&limit=10": {100_000, 10},
	} {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodGet, "/?"+query, nil)
		page, limit := httpapi.Page(c)
		require.Equal(t, want, [2]int{page, limit}, query)
	}
}

func TestNotModified(t *testing.T) {
	const etag = `"abc"`
	for header, want := range map[string]bool{
		``: false, `"abc"`: true, `W/"abc"`: true, `"x", W/"abc"`: true, `*`: true, `"abcd"`: false, `abc`: false,
	} {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
		if header != "" {
			c.Request.Header.Set("If-None-Match", header)
		}
		require.Equal(t, want, httpapi.NotModified(c, etag), header)
	}
}
