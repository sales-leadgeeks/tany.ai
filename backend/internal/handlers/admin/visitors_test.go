package admin

import (
	"encoding/csv"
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

const (
	chatOne = "00000000-0000-0000-0000-000000000001"
	chatTwo = "00000000-0000-0000-0000-000000000002"
)

func newVisitorsEngine(t *testing.T) (*gin.Engine, *sqlx.DB) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	db := testdb.New(t)
	for _, statement := range []string{
		`INSERT INTO leads (name, email, message, source, created_at) VALUES
			('Siti', 'siti@example.com', '=HYPERLINK("http://evil","klik")', 'contact_form', '2026-01-01T17:30:00Z'),
			('Budi 100%', 'budi@example.com', 'Butuh website', 'contact_form', '2026-01-02T00:00:00Z'),
			(NULL, NULL, NULL, NULL, '2025-01-01T00:00:00Z')`,
		`INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES
			('` + chatOne + `', 'Harga', '2026-01-01', '2026-01-03'),
			('` + chatTwo + `', 'Proyek', '2026-01-02', '2026-01-02'),
			(gen_random_uuid(), 'Kosong', '2026-01-02', '2026-01-04')`,
		`INSERT INTO chat_history (chat_id, user_input, model, prompt, prompt_hash, prompt_length, response_text, created_at) VALUES
			('` + chatOne + `', 'Berapa harganya?', 'm', '', '', 0, 'IDR 5.000.000', '2026-01-01T00:00:00Z'),
			('` + chatOne + `', '+62 811', 'm', '', '', 0, 'Baik', '2026-01-01T00:01:00Z'),
			('` + chatTwo + `', 'Contoh proyek?', 'm', '', '', 0, 'Dashboard', '2026-01-02T00:00:00Z')`,
	} {
		_, err := db.Exec(statement)
		require.NoError(t, err)
	}
	handler := NewVisitorsHandler(repos.NewLeadRepository(db), repos.NewConversationRepository(db))
	engine := gin.New()
	engine.Use(testdb.Tenant())
	engine.GET("/leads", handler.ListLeads)
	engine.GET("/leads/export", handler.ExportLeads)
	engine.DELETE("/leads/:id", handler.DeleteLead)
	engine.GET("/chats", handler.ListConversations)
	engine.GET("/chats/export", handler.ExportConversations)
	engine.GET("/chats/:id", handler.GetConversation)
	engine.DELETE("/chats/:id", handler.DeleteConversation)
	return engine, db
}

func request(engine *gin.Engine, method, path string) *httptest.ResponseRecorder {
	res := httptest.NewRecorder()
	engine.ServeHTTP(res, httptest.NewRequest(method, path, nil))
	return res
}

type listBody struct {
	Items []map[string]any `json:"items"`
	Total int              `json:"total"`
}

func list(t *testing.T, engine *gin.Engine, path string) listBody {
	t.Helper()
	res := request(engine, http.MethodGet, path)
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var body listBody
	require.NoError(t, json.Unmarshal(res.Body.Bytes(), &body))
	return body
}

func TestLeadsAreListedSearchedAndPaginated(t *testing.T) {
	engine, _ := newVisitorsEngine(t)
	all := list(t, engine, "/leads")
	require.Equal(t, 3, all.Total)
	require.Equal(t, "Budi 100%", all.Items[0]["name"], "newest first")

	page := list(t, engine, "/leads?limit=1&page=2")
	require.Equal(t, 3, page.Total)
	require.Equal(t, "Siti", page.Items[0]["name"])

	require.Equal(t, 1, list(t, engine, "/leads?q=SITI").Total)
	require.Equal(t, 1, list(t, engine, "/leads?q=100%25").Total, "% is matched literally")
	require.Equal(t, 0, list(t, engine, "/leads?q=_").Total, "_ is matched literally")
	require.Equal(t, http.StatusBadRequest, request(engine, http.MethodGet, "/leads?sort=password").Code)
}

func readCSV(t *testing.T, res *httptest.ResponseRecorder) [][]string {
	t.Helper()
	require.Equal(t, http.StatusOK, res.Code)
	require.Equal(t, "text/csv; charset=utf-8", res.Header().Get("Content-Type"))
	require.Contains(t, res.Header().Get("Content-Disposition"), "attachment")
	require.Equal(t, "no-store", res.Header().Get("Cache-Control"))
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(res.Body.String(), "\ufeff")))
	reader.FieldsPerRecord = -1
	rows, err := reader.ReadAll()
	require.NoError(t, err)
	return rows
}

func TestLeadsExport(t *testing.T) {
	engine, _ := newVisitorsEngine(t)
	rows := readCSV(t, request(engine, http.MethodGet, "/leads/export"))
	require.Len(t, rows, 4, "every lead, not one page")
	require.Equal(t, []string{"id", "created_at_utc", "name", "email", "message", "source"}, rows[0])
	require.Equal(t, []string{"2026-01-01 17:30:00", "Siti", "siti@example.com", `'=HYPERLINK("http://evil","klik")`, "contact_form"}, rows[2][1:])
	require.Len(t, readCSV(t, request(engine, http.MethodGet, "/leads/export?q=budi")), 2, "the export honours the search")
}

func TestConversationsAreListedAndSearched(t *testing.T) {
	engine, _ := newVisitorsEngine(t)
	all := list(t, engine, "/chats")
	require.Equal(t, 2, all.Total, "sessions without messages are left out")
	require.Equal(t, "Harga", all.Items[0]["title"], "most recently active first")
	require.EqualValues(t, 2, all.Items[0]["messageCount"])
	require.Equal(t, "Proyek", list(t, engine, "/chats?q=dashboard").Items[0]["title"], "answers are searched too")

	res := request(engine, http.MethodGet, "/chats/"+chatOne)
	require.Equal(t, http.StatusOK, res.Code)
	require.Less(t, strings.Index(res.Body.String(), "Berapa"), strings.Index(res.Body.String(), "+62"), "oldest first")
}

func TestConversationsExport(t *testing.T) {
	engine, _ := newVisitorsEngine(t)
	rows := readCSV(t, request(engine, http.MethodGet, "/chats/export"))
	require.Len(t, rows, 4)
	require.Equal(t, []string{chatTwo, "2026-01-02 00:00:00", "Contoh proyek?", "Dashboard", "m"}, rows[1])
	require.Equal(t, "'+62 811", rows[3][2])
}

func TestExportSaysWhenItIsIncomplete(t *testing.T) {
	engine, db := newVisitorsEngine(t)
	_, err := db.Exec(`ALTER TABLE leads RENAME TO leads_gone`)
	require.NoError(t, err)
	rows := readCSV(t, request(engine, http.MethodGet, "/leads/export"))
	require.Contains(t, rows[len(rows)-1][0], "ERROR")
}

func TestVisitorDataCanBeDeleted(t *testing.T) {
	engine, db := newVisitorsEngine(t)
	require.Equal(t, http.StatusNoContent, request(engine, http.MethodDelete, "/chats/"+chatOne).Code)
	var messages int
	require.NoError(t, db.Get(&messages, `SELECT COUNT(*) FROM chat_history WHERE chat_id = $1`, chatOne))
	require.Zero(t, messages)

	id := list(t, engine, "/leads?q=siti").Items[0]["id"].(string)
	require.Equal(t, http.StatusNoContent, request(engine, http.MethodDelete, "/leads/"+id).Code)
	require.Equal(t, 2, list(t, engine, "/leads").Total)

	for _, path := range []string{"/leads/", "/chats/"} {
		require.Equal(t, http.StatusNotFound, request(engine, http.MethodDelete, path+uuid.NewString()).Code)
		require.Equal(t, http.StatusBadRequest, request(engine, http.MethodDelete, path+"nope").Code)
	}
	require.Equal(t, http.StatusNotFound, request(engine, http.MethodGet, "/chats/"+uuid.NewString()).Code)
}
