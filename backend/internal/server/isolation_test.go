package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// installation is the whole API with two tenants: the default one at main.example,
// and Budi at budi.example.
type installation struct {
	t      *testing.T
	db     *sqlx.DB
	server *Server
	// owner and budi are access tokens.
	owner, budi string
}

func newInstallation(t *testing.T) *installation {
	t.Helper()
	gin.SetMode(gin.TestMode)
	in := &installation{t: t, db: testdb.New(t)}
	cfg := testConfig(t)
	cfg.MultiTenant, cfg.EnableAnalytics = true, true
	cfg.FrontendOrigins = []string{"https://main.example"}
	var err error
	in.server, err = New(in.db, cfg)
	require.NoError(t, err)

	in.db.MustExec(addOwner)
	in.owner = in.signIn("owner@example.com")
	in.must(http.StatusCreated, "POST", "/api/admin/tenants", in.owner, "", `{"name":"Budi","domains":["Budi.example"],"adminEmail":"budi@example.com","adminPassword":"sungai hutan biru 8"}`)
	in.budi = in.signIn("budi@example.com")
	return in
}

func (in *installation) call(method, path, token, site, body string) (int, string) {
	in.t.Helper()
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	if site != "" {
		request.Header.Set("Origin", site)
	}
	request.Header.Set("X-Visitor-Token", strings.Repeat("v", 43))
	recorder := httptest.NewRecorder()
	in.server.engine.ServeHTTP(recorder, request)
	return recorder.Code, recorder.Body.String()
}

func (in *installation) must(status int, method, path, token, site, body string) string {
	in.t.Helper()
	got, response := in.call(method, path, token, site, body)
	require.Equal(in.t, status, got, "%s %s: %s", method, path, response)
	return response
}

// signIn returns an access token without the slow password check.
func (in *installation) signIn(email string) string {
	in.t.Helper()
	cfg := testConfig(in.t)
	tokens, err := auth.NewTokenService(cfg.JWTSecret, cfg.AccessTokenTTL, cfg.RefreshTokenTTL)
	require.NoError(in.t, err)
	user, roles, err := repos.NewUserRepository(in.db).GetByEmail(in.t.Context(), email)
	require.NoError(in.t, err)
	token, err := tokens.GenerateAccessToken(auth.Subject{ID: user.ID, Email: user.Email, Roles: roles})
	require.NoError(in.t, err)
	return token
}

const addOwner = `WITH u AS (INSERT INTO users (email, password_hash) VALUES ('owner@example.com', 'x') RETURNING id)
	INSERT INTO user_roles (user_id, role) SELECT id, 'admin' FROM u`

func idOf(t *testing.T, response string) string {
	t.Helper()
	var created struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal([]byte(response), &created))
	require.NotEmpty(t, created.Data.ID, response)
	return created.Data.ID
}

// fill gives a tenant some of everything, with a mark in every text.
func (in *installation) fill(token, site, mark string) (ids map[string]string) {
	in.t.Helper()
	ids = map[string]string{}
	in.must(http.StatusOK, "PUT", "/api/admin/profile", token, "", fmt.Sprintf(`{"name":"%s","title":"%[1]s"}`, mark))
	ids["skills"] = idOf(in.t, in.must(http.StatusCreated, "POST", "/api/admin/skills", token, "", fmt.Sprintf(`{"name":"%s skill"}`, mark)))
	ids["services"] = idOf(in.t, in.must(http.StatusCreated, "POST", "/api/admin/services", token, "", fmt.Sprintf(`{"name":"%s service","is_active":true}`, mark)))
	ids["projects"] = idOf(in.t, in.must(http.StatusCreated, "POST", "/api/admin/projects", token, "", fmt.Sprintf(`{"title":"%s project","tech_stack":["%[1]s"]}`, mark)))
	in.must(http.StatusCreated, "POST", "/api/v1/leads", "", site, fmt.Sprintf(`{"name":"%s visitor","email":"%[1]s@example.com","message":"%[1]s has a question"}`, mark))
	var answer struct {
		ChatID string `json:"chatId"`
	}
	require.NoError(in.t, json.Unmarshal([]byte(in.must(http.StatusOK, "POST", "/api/v1/chat", "", site, fmt.Sprintf(`{"question":"%s question"}`, mark))), &answer))
	ids["chats"] = answer.ChatID
	return ids
}

func TestTenantsAreIsolated(t *testing.T) {
	in := newInstallation(t)
	mine := in.fill(in.owner, "https://main.example", "Sari")
	theirs := in.fill(in.budi, "https://budi.example", "Budi")
	in.db.MustExec(`WITH s AS (INSERT INTO external_sources (name, base_url, source_type) VALUES ('Sari blog', 'https://sari.example', 'auto') RETURNING id)
		INSERT INTO external_items (source_id, kind, title, url, hash) SELECT id, 'post', 'Sari post', 'https://sari.example/1', 'h' FROM s`)
	require.NoError(t, in.db.Get(newString(mine, "items"), `SELECT id FROM external_items`))
	require.NoError(t, in.db.Get(newString(mine, "sources"), `SELECT id FROM external_sources WHERE name = 'Sari blog'`))
	require.NoError(t, in.db.Get(newString(mine, "leads"), `SELECT id FROM leads WHERE name = 'Sari visitor'`))
	in.db.MustExec(`INSERT INTO jobs (id, kind, status, error, finished_at) VALUES (gen_random_uuid(), 'reindex', 'failed', 'Sari job', NOW())`)
	require.NoError(t, in.db.Get(newString(mine, "jobs"), `SELECT id FROM jobs`))

	t.Run("every list and report", func(t *testing.T) {
		marked := map[string]int{}
		for _, route := range in.server.engine.Routes() {
			if route.Method != http.MethodGet || !strings.HasPrefix(route.Path, "/api/admin/") || strings.Contains(route.Path, ":") ||
				strings.HasPrefix(route.Path, "/api/admin/tenants") || strings.HasPrefix(route.Path, "/api/admin/ai/") {
				continue
			}
			for who, token := range map[string]string{"Sari": in.owner, "Budi": in.budi} {
				response := in.must(http.StatusOK, "GET", route.Path, token, "", "")
				stranger := map[string]string{"Sari": "Budi", "Budi": "Sari"}[who]
				require.NotContains(t, response, stranger, "%s as %s", route.Path, who)
				if strings.Contains(response, who) {
					marked[who]++
				}
			}
		}
		require.GreaterOrEqual(t, marked["Sari"], 9, "the marks do show up for their owner")
		require.GreaterOrEqual(t, marked["Budi"], 7)
		for _, token := range []string{in.owner, in.budi} {
			require.Contains(t, in.must(http.StatusOK, "GET", "/api/admin/analytics/summary", token, "", ""), `"totalChats":1`)
			require.Contains(t, in.must(http.StatusOK, "GET", "/api/admin/analytics/ai-usage", token, "", ""), `"calls":1`)
		}
	})

	t.Run("every route with an ID", func(t *testing.T) {
		bodies := map[string]string{
			"PUT /api/admin/skills/:id": `{"name":"Stolen"}`, "PUT /api/admin/services/:id": `{"name":"Stolen"}`, "PUT /api/admin/projects/:id": `{"title":"Stolen"}`,
			"PATCH /api/admin/services/:id/toggle": `{"is_active":false}`, "PATCH /api/admin/projects/:id/feature": `{"is_featured":true}`,
			"PATCH /api/admin/external/items/:id/visibility": `{"visible":false}`,
		}
		resource := func(path string) string {
			for _, name := range []string{"skills", "services", "projects", "leads", "chats", "items", "sources", "jobs"} {
				if strings.Contains(path, "/"+name+"/:id") {
					return name
				}
			}
			return ""
		}
		tried := 0
		for _, route := range in.server.engine.Routes() {
			if !strings.HasPrefix(route.Path, "/api/admin/") || !strings.Contains(route.Path, ":id") || strings.HasPrefix(route.Path, "/api/admin/tenants") {
				continue
			}
			name := route.Method + " " + route.Path
			id := mine[resource(route.Path)]
			require.NotEmpty(t, id, "add %s to this test", name)
			in.must(http.StatusNotFound, route.Method, strings.Replace(route.Path, ":id", id, 1), in.budi, "", bodies[name])
			tried++
		}
		require.GreaterOrEqual(t, tried, 14)
		for _, name := range []string{"skills", "services", "projects"} {
			in.must(http.StatusNotFound, "PATCH", "/api/admin/"+name+"/reorder", in.budi, "", fmt.Sprintf(`[{"id":%q,"order":9}]`, mine[name]))
		}
		for table, id := range map[string]string{"skills": mine["skills"], "services": mine["services"], "projects": mine["projects"], "leads": mine["leads"], "chat_sessions": mine["chats"]} {
			var untouched bool
			require.NoError(t, in.db.Get(&untouched, `SELECT EXISTS (SELECT 1 FROM `+table+` t WHERE id = $1 AND t::text LIKE '%Sari%')`, id))
			require.True(t, untouched, table)
		}
		for _, name := range []string{"skills", "services", "projects"} {
			require.NotContains(t, in.must(http.StatusOK, "GET", "/api/admin/"+name, in.owner, "", ""), `"order":9`)
		}
	})

	t.Run("the public API", func(t *testing.T) {
		main, budi := "https://main.example", "https://budi.example"
		for site, want := range map[string]string{main: "Sari", budi: "Budi"} {
			stranger := map[string]string{main: "Budi", budi: "Sari"}[site]
			for _, path := range []string{"/api/v1/knowledge-base", "/api/v1/chats"} {
				response := in.must(http.StatusOK, "GET", path, "", site, "")
				require.Contains(t, response, want, path)
				require.NotContains(t, response, stranger, path)
			}
		}
		// The visitor has the same token on both sites, and still two histories.
		in.must(http.StatusNotFound, "GET", "/api/v1/chats/"+mine["chats"]+"/messages", "", budi, "")
		in.must(http.StatusNotFound, "DELETE", "/api/v1/chats/"+mine["chats"], "", budi, "")
		in.must(http.StatusOK, "GET", "/api/v1/chats/"+theirs["chats"]+"/messages", "", budi, "")
		require.NotContains(t, in.must(http.StatusOK, "POST", "/api/v1/chat", "", budi, fmt.Sprintf(`{"question":"next","chatId":%q}`, mine["chats"])), mine["chats"])
		for _, path := range []string{"/api/v1/knowledge-base", "/api/v1/chats"} {
			in.must(http.StatusNotFound, "GET", path, "", "https://unknown.example", "")
		}
	})

	t.Run("an edit reaches the right site only", func(t *testing.T) {
		in.must(http.StatusOK, "PUT", "/api/admin/services/"+theirs["services"], in.budi, "", `{"name":"Budi update","is_active":true}`)
		require.Contains(t, in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", "https://budi.example", ""), "Budi update")
		require.NotContains(t, in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", "https://main.example", ""), "Budi")
	})
}

func newString(values map[string]string, key string) *stringField { return &stringField{values, key} }

// stringField scans a UUID into a map.
type stringField struct {
	values map[string]string
	key    string
}

func (f *stringField) Scan(value any) error {
	f.values[f.key] = fmt.Sprint(value)
	return nil
}

func TestTenantAdminsDoNotRunTheInstallation(t *testing.T) {
	in := newInstallation(t)
	for _, route := range in.server.engine.Routes() {
		if strings.HasPrefix(route.Path, "/api/admin/tenants") || strings.HasPrefix(route.Path, "/api/admin/ai/") {
			in.must(http.StatusForbidden, route.Method, strings.Replace(route.Path, ":id", "00000000-0000-0000-0000-000000000001", 1), in.budi, "", `{}`)
		}
	}

	sites := in.must(http.StatusOK, "GET", "/api/admin/tenants", in.owner, "", "")
	require.Contains(t, sites, `"domains":["budi.example"],"admins":["budi@example.com"],"isDefault":false`)
	for body, problem := range map[string]string{
		`{"name":"Eve","domains":[],"adminEmail":"eve@example.com","adminPassword":"sungai hutan biru 8"}`:             `"domains":"is required"`,
		`{"name":"Eve","domains":["not a host"],"adminEmail":"eve@example.com","adminPassword":"sungai hutan biru 8"}`: `"domains":"must be host names`,
		`{"name":"Eve","domains":["eve.example"],"adminEmail":"eve@example.com","adminPassword":"password123456"}`:     `"adminPassword":"is too easy to guess"`,
		`{"name":" ","domains":["eve.example"],"adminEmail":"eve","adminPassword":"sungai hutan biru 8"}`:              `"adminEmail":"must be a valid email address"`,
	} {
		require.Contains(t, in.must(http.StatusBadRequest, "POST", "/api/admin/tenants", in.owner, "", body), problem)
	}
	for body, field := range map[string]string{
		`{"name":"Eve","domains":["budi.example"],"adminEmail":"eve@example.com","adminPassword":"sungai hutan biru 8"}`:  `"domains":"is already in use"`,
		`{"name":"Eve","domains":["eve.example"],"adminEmail":"OWNER@example.com","adminPassword":"sungai hutan biru 8"}`: `"adminEmail":"is already in use"`,
	} {
		require.Contains(t, in.must(http.StatusConflict, "POST", "/api/admin/tenants", in.owner, "", body), field)
	}

	// The configuration gives this one to the first site, whatever the database says.
	require.Contains(t, in.must(http.StatusConflict, "POST", "/api/admin/tenants", in.owner, "",
		`{"name":"Eve","domains":["main.example"],"adminEmail":"eve@example.com","adminPassword":"sungai hutan biru 8"}`), `"domains":"is already in use"`)

	var budi string
	require.NoError(t, in.db.Get(&budi, `SELECT id FROM tenants WHERE name = 'Budi'`))
	in.must(http.StatusConflict, "PUT", "/api/admin/tenants/"+budi, in.owner, "", `{"name":"Budi","domains":["main.example"]}`)
	in.must(http.StatusOK, "PUT", "/api/admin/tenants/00000000-0000-0000-0000-000000000001", in.owner, "", `{"name":"Sari","domains":["main.example"]}`)
	in.must(http.StatusOK, "PUT", "/api/admin/tenants/"+budi, in.owner, "", `{"name":"Budi","domains":["baru.example"]}`)
	in.must(http.StatusNotFound, "GET", "/api/v1/knowledge-base", "", "https://budi.example", "")
	in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", "https://baru.example", "")

	in.must(http.StatusConflict, "DELETE", "/api/admin/tenants/00000000-0000-0000-0000-000000000001", in.owner, "", "")
	in.must(http.StatusNoContent, "DELETE", "/api/admin/tenants/"+budi, in.owner, "", "")
	in.must(http.StatusUnauthorized, "GET", "/api/admin/profile", in.budi, "", "")
	in.must(http.StatusNotFound, "GET", "/api/v1/knowledge-base", "", "https://baru.example", "")
}

// The web server loads the pages of all sites, so for the API they come from one
// address. A busy site must not make the others unavailable.
func TestEachSiteHasItsOwnLimit(t *testing.T) {
	in := newInstallation(t)
	status := http.StatusOK
	for requests := 0; status == http.StatusOK; requests++ {
		require.Less(t, requests, 1000, "there is no limit")
		status, _ = in.call("GET", "/api/v1/knowledge-base", "", "https://main.example", "")
	}
	require.Equal(t, http.StatusTooManyRequests, status)
	in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", "https://budi.example", "")
}

func TestASingleTenantInstallationHasNoSites(t *testing.T) {
	gin.SetMode(gin.TestMode)
	in := &installation{t: t, db: testdb.New(t)}
	var err error
	in.server, err = New(in.db, testConfig(t))
	require.NoError(t, err)
	in.db.MustExec(addOwner)
	in.owner = in.signIn("owner@example.com")
	require.Contains(t, in.must(http.StatusNotFound, "GET", "/api/admin/tenants", in.owner, "", ""), "MULTI_TENANT is off")
	// Any address works, as before: nobody has to configure one.
	in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", "https://whatever.example", "")
}
