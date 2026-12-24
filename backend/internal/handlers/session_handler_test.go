package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

var (
	visitorA = strings.Repeat("a", 43)
	visitorB = strings.Repeat("b", 43)
)

type chatAPI struct {
	t      *testing.T
	db     *sqlx.DB
	engine *gin.Engine
}

// newChatAPI wires the chat and session handlers to a real database.
func newChatAPI(t *testing.T) *chatAPI {
	t.Helper()
	gin.SetMode(gin.TestMode)
	db := testdb.New(t)
	sessions, history := repos.NewSessionRepository(db), repos.NewChatHistoryRepository(db)
	chat := NewChatHandler(ChatHandlerConfig{
		Knowledge: &stubKnowledge{base: kb.KnowledgeBase{Profile: kb.Profile{Name: "Tanya"}}},
		Provider:  &stubProvider{response: "Jawaban"}, ModelName: "mock-model", ProviderName: "mock",
		History: history, Sessions: sessions,
	})
	session := NewSessionHandler(sessions, history)
	engine := gin.New()
	engine.POST("/chat", chat.HandleChat)
	engine.POST("/chat/stream", chat.HandleChatStream)
	engine.POST("/chats", session.CreateSession)
	engine.GET("/chats", session.ListSessions)
	engine.GET("/chats/:id/messages", session.GetMessages)
	engine.PATCH("/chats/:id", session.UpdateTitle)
	engine.DELETE("/chats/:id", session.DeleteSession)
	return &chatAPI{t: t, db: db, engine: engine}
}

func (a *chatAPI) do(method, path, visitor, body string) *httptest.ResponseRecorder {
	a.t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if visitor != "" {
		req.Header.Set(VisitorTokenHeader, visitor)
	}
	// Everyone shares one address, as behind an edge proxy.
	req.RemoteAddr = "203.0.113.7:5555"
	res := httptest.NewRecorder()
	a.engine.ServeHTTP(res, req)
	return res
}

func (a *chatAPI) ask(visitor, chatID, question string) ChatResponse {
	a.t.Helper()
	body, err := json.Marshal(ChatRequest{Question: question, ChatID: chatID})
	require.NoError(a.t, err)
	res := a.do(http.MethodPost, "/chat", visitor, string(body))
	require.Equal(a.t, http.StatusOK, res.Code, res.Body.String())
	var reply ChatResponse
	require.NoError(a.t, json.Unmarshal(res.Body.Bytes(), &reply))
	return reply
}

func decodeData[T any](t *testing.T, res *httptest.ResponseRecorder) T {
	t.Helper()
	require.Equal(t, http.StatusOK, res.Code, res.Body.String())
	var body struct {
		Data T `json:"data"`
	}
	require.NoError(t, json.Unmarshal(res.Body.Bytes(), &body))
	return body.Data
}

func TestVisitorsSeeOnlyTheirOwnConversations(t *testing.T) {
	api := newChatAPI(t)
	reply := api.ask(visitorA, "", "Halo?")
	path := "/chats/" + reply.ChatID

	mine := decodeData[[]models.ChatSession](t, api.do(http.MethodGet, "/chats", visitorA, ""))
	require.Len(t, mine, 1)
	require.Equal(t, "Halo?", mine[0].Title)

	messages := decodeData[[]dto.ChatMessageResponse](t, api.do(http.MethodGet, path+"/messages", visitorA, ""))
	require.Len(t, messages, 1)
	require.Equal(t, "Halo?", messages[0].UserInput)
	require.Equal(t, "Jawaban", messages[0].ResponseText)

	// Same address, different browser; and a caller without a token.
	for _, other := range []string{visitorB, "", "too-short"} {
		require.Empty(t, decodeData[[]models.ChatSession](t, api.do(http.MethodGet, "/chats", other, "")))
		require.Equal(t, http.StatusNotFound, api.do(http.MethodGet, path+"/messages", other, "").Code)
		require.Equal(t, http.StatusNotFound, api.do(http.MethodPatch, path, other, `{"title":"x"}`).Code)
		require.Equal(t, http.StatusNotFound, api.do(http.MethodDelete, path, other, "").Code)
	}

	require.Equal(t, http.StatusOK, api.do(http.MethodPatch, path, visitorA, `{"title":" Judul   baru "}`).Code)
	require.Equal(t, "Judul baru", decodeData[[]models.ChatSession](t, api.do(http.MethodGet, "/chats", visitorA, ""))[0].Title)
	require.Equal(t, http.StatusOK, api.do(http.MethodDelete, path, visitorA, "").Code)
	require.Empty(t, decodeData[[]models.ChatSession](t, api.do(http.MethodGet, "/chats", visitorA, "")))
}

// The messages endpoint used to serialize Go field names and expose the prompt
// hash, so the browser could not restore a conversation.
func TestMessagesUseTheDocumentedFields(t *testing.T) {
	api := newChatAPI(t)
	reply := api.ask(visitorA, "", "Halo?")
	body := api.do(http.MethodGet, "/chats/"+reply.ChatID+"/messages", visitorA, "").Body.String()
	require.Contains(t, body, `"userInput":"Halo?"`)
	require.NotContains(t, strings.ToLower(body), "prompt")
}

func TestChatContinuesTheSameConversation(t *testing.T) {
	api := newChatAPI(t)
	first := api.ask(visitorA, "", "Satu")
	second := api.ask(visitorA, first.ChatID, "Dua")
	require.Equal(t, first.ChatID, second.ChatID)
	messages := decodeData[[]dto.ChatMessageResponse](t, api.do(http.MethodGet, "/chats/"+first.ChatID+"/messages", visitorA, ""))
	require.Equal(t, []string{"Satu", "Dua"}, []string{messages[0].UserInput, messages[1].UserInput})
}

// An expired or foreign ID used to fail with a 500. It must start a new
// conversation instead of touching the existing one.
func TestChatWithAnInaccessibleIDStartsANewConversation(t *testing.T) {
	api := newChatAPI(t)
	foreign := api.ask(visitorA, "", "Rahasia A")
	for _, id := range []string{uuid.NewString(), foreign.ChatID} {
		reply := api.ask(visitorB, id, "Halo dari B")
		require.NotEqual(t, id, reply.ChatID)
	}
	messages := decodeData[[]dto.ChatMessageResponse](t, api.do(http.MethodGet, "/chats/"+foreign.ChatID+"/messages", visitorA, ""))
	require.Len(t, messages, 1)
}

func TestSessionsStoreNothingDerivedFromTheAddressOrTheRawToken(t *testing.T) {
	for _, path := range []string{"/chat", "/chat/stream", "/chats"} {
		t.Run(path, func(t *testing.T) {
			api := newChatAPI(t)
			res := api.do(http.MethodPost, path, visitorA, `{"question":"Halo?","title":"Manual"}`)
			require.Less(t, res.Code, 300, res.Body.String())
			var row struct {
				IPHash    string `db:"ip_hash"`
				OwnerHash string `db:"owner_hash"`
			}
			require.NoError(t, api.db.Get(&row, `SELECT ip_hash, owner_hash FROM chat_sessions`))
			require.Empty(t, row.IPHash)
			require.Len(t, row.OwnerHash, 64)
			require.NotEqual(t, visitorA, row.OwnerHash)
			require.NotContains(t, res.Body.String(), row.OwnerHash)
			require.NotContains(t, res.Body.String(), "203.0.113.7")
		})
	}
}

// Slicing 60 runes after checking for 60 bytes used to panic.
func TestChatTitlesHandleMultiByteQuestions(t *testing.T) {
	api := newChatAPI(t)
	for _, runes := range []int{30, 60, 61, 200} {
		api.ask(visitorA, "", strings.Repeat("界", runes))
	}
	for _, session := range decodeData[[]models.ChatSession](t, api.do(http.MethodGet, "/chats", visitorA, "")) {
		require.LessOrEqual(t, len([]rune(session.Title)), autoSessionTitleRunes)
	}
}

func TestSessionValidation(t *testing.T) {
	api := newChatAPI(t)
	require.Equal(t, http.StatusCreated, api.do(http.MethodPost, "/chats", visitorA, "").Code, "the body is optional")
	id := uuid.NewString()
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{http.MethodPost, "/chats", `{`, http.StatusBadRequest},
		{http.MethodPost, "/chats", `{"title":"` + strings.Repeat("x", 5000) + `"}`, http.StatusBadRequest},
		{http.MethodPatch, "/chats/" + id, `{"title":"  "}`, http.StatusBadRequest},
		{http.MethodPatch, "/chats/" + id, ``, http.StatusBadRequest},
		{http.MethodPatch, "/chats/not-a-uuid", `{"title":"x"}`, http.StatusBadRequest},
		{http.MethodGet, "/chats/not-a-uuid/messages", ``, http.StatusBadRequest},
		{http.MethodDelete, "/chats/not-a-uuid", ``, http.StatusBadRequest},
		{http.MethodDelete, "/chats/" + id, ``, http.StatusNotFound},
		{http.MethodPost, "/chat", `{"question":"x","chatId":"not-a-uuid"}`, http.StatusBadRequest},
		{http.MethodPost, "/chat", `{"question":"   "}`, http.StatusBadRequest},
	} {
		require.Equal(t, tc.status, api.do(tc.method, tc.path, visitorA, tc.body).Code, "%s %s %s", tc.method, tc.path, tc.body)
	}
}
