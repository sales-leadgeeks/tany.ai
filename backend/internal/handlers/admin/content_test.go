package admin

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// contentAPI is the content part of the admin API on a real database.
type contentAPI struct {
	t             *testing.T
	db            *sqlx.DB
	engine        *gin.Engine
	invalidations int
}

func newContentAPI(t *testing.T) *contentAPI {
	gin.SetMode(gin.TestMode)
	a := &contentAPI{t: t, db: testdb.New(t), engine: gin.New()}
	invalidate := func(context.Context) { a.invalidations++ }
	a.engine.Use(testdb.Tenant())

	profile := NewProfileHandler(repos.NewProfileRepository(a.db), invalidate, "cdn.example.com")
	a.engine.GET("/profile", profile.Get)
	a.engine.PUT("/profile", profile.Put)
	skills := NewSkillHandler(repos.NewSkillRepository(a.db), invalidate)
	a.engine.GET("/skills", skills.List)
	a.engine.POST("/skills", skills.Create)
	a.engine.PATCH("/skills/reorder", skills.Reorder)
	services := NewServiceHandler(repos.NewServiceRepository(a.db), invalidate)
	a.engine.POST("/services", services.Create)
	a.engine.PUT("/services/:id", services.Update)
	projects := NewProjectHandler(repos.NewProjectRepository(a.db), invalidate)
	a.engine.POST("/projects", projects.Create)
	a.engine.PUT("/projects/:id", projects.Update)
	items := NewExternalItemHandler(repos.NewExternalItemRepository(a.db), invalidate)
	a.engine.GET("/items", items.List)
	a.engine.PATCH("/items/:id/visibility", items.ToggleVisibility)
	return a
}

type contentReply struct {
	Data  map[string]any   `json:"data"`
	Items []map[string]any `json:"items"`
	Total int              `json:"total"`
	Error struct {
		Details map[string]string `json:"details"`
	} `json:"error"`
}

func (a *contentAPI) call(method, path, body string, want int) contentReply {
	a.t.Helper()
	rec := httptest.NewRecorder()
	a.engine.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
	require.Equal(a.t, want, rec.Code, rec.Body.String())
	var reply contentReply
	if rec.Body.Len() > 0 {
		require.NoError(a.t, json.Unmarshal(rec.Body.Bytes(), &reply))
	}
	return reply
}

func TestServiceInput(t *testing.T) {
	a := newContentAPI(t)
	invalid := a.call(http.MethodPost, "/services", `{"name":" x ","price_min":10,"price_max":5,"currency":"rupiah"}`, http.StatusBadRequest)
	require.Equal(t, map[string]string{"name": "must be at least 2 characters", "currency": "must be a three-letter currency code"}, invalid.Error.Details)
	invalid = a.call(http.MethodPost, "/services", `{"name":"Audit","price_min":10,"price_max":5}`, http.StatusBadRequest)
	require.Equal(t, map[string]string{"price_max": "must be greater than or equal to price_min"}, invalid.Error.Details)
	require.Zero(t, a.invalidations)

	created := a.call(http.MethodPost, "/services", `{"name":" Audit ","price_min":5,"price_max":10,"currency":"idr"}`, http.StatusCreated).Data
	require.Equal(t, "Audit", created["name"])
	require.Equal(t, "IDR", created["currency"])
	require.Equal(t, true, created["is_active"])
	require.Equal(t, 1, a.invalidations)

	path := "/services/" + created["id"].(string)
	updated := a.call(http.MethodPut, path, `{"name":"Audit","price_min":5,"price_max":null}`, http.StatusOK).Data
	require.EqualValues(t, 5, updated["price_min"])
	require.Nil(t, updated["price_max"], "a price can be removed")

	a.call(http.MethodPut, "/services/not-an-id", `{"name":"Audit"}`, http.StatusBadRequest)
	a.call(http.MethodPut, "/services/"+uuid.NewString(), `{"name":"Audit"}`, http.StatusNotFound)
}

func TestProjectInput(t *testing.T) {
	a := newContentAPI(t)
	for body, field := range map[string]string{
		`{"title":"Toko","project_url":"javascript:alert(1)"}`:              "project_url",
		`{"title":"Toko","image_url":"data:text/html,x"}`:                   "image_url",
		`{"title":"Toko","tech_stack":["` + strings.Repeat("a", 33) + `"]}`: "tech_stack",
		`{"title":["Toko"]}`: "title",
	} {
		reply := a.call(http.MethodPost, "/projects", body, http.StatusBadRequest)
		require.Contains(t, reply.Error.Details, field, body)
	}

	created := a.call(http.MethodPost, "/projects", `{"title":"Toko","tech_stack":[" Go ","Next.js"]}`, http.StatusCreated).Data
	require.Equal(t, []any{"Go", "Next.js"}, created["tech_stack"])
	path := "/projects/" + created["id"].(string)
	kept := a.call(http.MethodPut, path, `{"title":"Toko"}`, http.StatusOK).Data
	require.Equal(t, []any{"Go", "Next.js"}, kept["tech_stack"])
	cleared := a.call(http.MethodPut, path, `{"title":"Toko","tech_stack":[]}`, http.StatusOK).Data
	require.Empty(t, cleared["tech_stack"], "the list can be emptied")
}

func TestReorderInput(t *testing.T) {
	a := newContentAPI(t)
	first := a.call(http.MethodPost, "/skills", `{"name":"Go"}`, http.StatusCreated).Data["id"].(string)
	second := a.call(http.MethodPost, "/skills", `{"name":"SQL"}`, http.StatusCreated).Data["id"].(string)
	item := func(id string, order string) string { return `{"id":"` + id + `","order":` + order + `}` }

	for _, body := range []string{
		`[]`, `{}`, `[{"order":1}]`, `[` + item(first, "-1") + `]`,
		`[` + item(first, "0") + `,` + item(first, "1") + `]`,
	} {
		a.call(http.MethodPatch, "/skills/reorder", body, http.StatusBadRequest)
	}
	a.call(http.MethodPatch, "/skills/reorder", `[`+item(second, "0")+`,`+item(uuid.NewString(), "1")+`]`, http.StatusNotFound)
	a.call(http.MethodPatch, "/skills/reorder", `[`+item(second, "0")+`,`+item(first, "1")+`]`, http.StatusNoContent)
	list := a.call(http.MethodGet, "/skills", "", http.StatusOK).Items
	require.Equal(t, "SQL", list[0]["name"])
}

func TestListPagesDoNotOverlapWhenOrdersAreEqual(t *testing.T) {
	a := newContentAPI(t)
	a.db.MustExec(`INSERT INTO skills (name, "order") SELECT 'Skill ' || n, 0 FROM generate_series(1, 25) n`)
	seen := map[any]bool{}
	for _, page := range []string{"1", "2", "3"} {
		for _, skill := range a.call(http.MethodGet, "/skills?limit=10&page="+page, "", http.StatusOK).Items {
			seen[skill["id"]] = true
		}
	}
	require.Len(t, seen, 25)
	require.Empty(t, a.call(http.MethodGet, "/skills?page=9223372036854775807", "", http.StatusOK).Items)
	a.call(http.MethodGet, "/skills?sort=password", "", http.StatusBadRequest)
}

func TestProfileInput(t *testing.T) {
	a := newContentAPI(t)
	a.call(http.MethodGet, "/profile", "", http.StatusNotFound)
	created := a.call(http.MethodPut, "/profile", `{"name":"Budi","title":"Konsultan"}`, http.StatusOK).Data

	// There is one profile, whatever ID a client sends.
	again := a.call(http.MethodPut, "/profile", `{"id":"`+uuid.NewString()+`","name":"Budi","title":"Direktur"}`, http.StatusOK).Data
	require.Equal(t, created["id"], again["id"])
	var profiles int
	require.NoError(t, a.db.Get(&profiles, `SELECT COUNT(*) FROM profile`))
	require.Equal(t, 1, profiles)

	invalid := a.call(http.MethodPut, "/profile", `{"name":"Budi","title":"Direktur","avatar_url":"https://evil.example/a.png"}`, http.StatusBadRequest)
	require.Equal(t, map[string]string{"avatar_url": "avatar URL host is not approved"}, invalid.Error.Details)

	// An avatar from before the allowlist changed must not block other edits.
	a.db.MustExec(`UPDATE profile SET avatar_url = 'https://old.example/a.png'`)
	a.call(http.MethodPut, "/profile", `{"name":"Budi","title":"Komisaris","avatar_url":"https://old.example/a.png"}`, http.StatusOK)
}

func TestExternalItemInput(t *testing.T) {
	a := newContentAPI(t)
	source, item := uuid.New(), uuid.New()
	a.db.MustExec(`INSERT INTO external_sources (id, name, base_url, source_type) VALUES ($1, 'Blog', 'https://blog.example', 'auto')`, source)
	a.db.MustExec(`INSERT INTO external_items (id, source_id, kind, title, url, hash, visible) VALUES ($1, $2, 'post', 'Judul', 'https://blog.example/1', 'h', TRUE)`, item, source)

	path := "/items/" + item.String() + "/visibility"
	require.Equal(t, map[string]string{"visible": "is required"}, a.call(http.MethodPatch, path, `{}`, http.StatusBadRequest).Error.Details)
	require.Equal(t, 1, a.call(http.MethodGet, "/items?visible=true&sourceId="+source.String(), "", http.StatusOK).Total)
	require.Equal(t, false, a.call(http.MethodPatch, path, `{"visible":false}`, http.StatusOK).Data["visible"])
	require.Contains(t, a.call(http.MethodGet, "/items?sourceId=x", "", http.StatusBadRequest).Error.Details, "sourceId")
	require.Contains(t, a.call(http.MethodGet, "/items?visible=maybe", "", http.StatusBadRequest).Error.Details, "visible")
}
