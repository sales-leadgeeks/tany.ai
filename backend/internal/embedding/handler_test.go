package embedding

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestUpdateWeightAcceptsZero(t *testing.T) {
	gin.SetMode(gin.TestMode)
	service := newService(t, newStubModels())

	router := gin.New()
	router.Use(testdb.Tenant())
	router.PATCH("/weight", NewHandler(service, nil, nil, nil).UpdateWeight)
	req := httptest.NewRequest(http.MethodPatch, "/weight", bytes.NewBufferString(`{"weight":0}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	summary, err := service.Summary(testdb.Context(t))
	require.NoError(t, err)
	require.Zero(t, summary.Weight)
}

type stubKnowledge struct{ err error }

func (s stubKnowledge) Get(context.Context) (kb.KnowledgeBase, string, bool, error) {
	return base, "", false, s.err
}

// runNow runs a job before it answers.
type runNow struct {
	result any
	err    error
}

func (r *runNow) Submit(ctx context.Context, kind jobs.Kind, work jobs.Work) (jobs.Job, error) {
	r.result, r.err = work(ctx)
	return jobs.Job{ID: uuid.New(), Kind: kind, Status: jobs.StatusRunning}, nil
}

func TestAdminEndpoints(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testdb.New(t)
	service := NewService(NewRepository(db), newStubModels(), Options{Enabled: true, Dimension: ai.EmbeddingDimensions})
	knowledge, submitter, invalidated := &stubKnowledge{}, &runNow{}, 0
	handler := NewHandler(service, knowledge, func(context.Context) { invalidated++ }, submitter)
	router := gin.New()
	router.Use(testdb.Tenant())
	router.GET("/", handler.Summary)
	router.POST("/reindex", handler.Reindex)
	router.POST("/reset", handler.Reset)
	router.PATCH("/weight", handler.UpdateWeight)
	call := func(method, path, body string) int {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec.Code
	}

	require.Equal(t, http.StatusAccepted, call(http.MethodPost, "/reindex", ""))
	require.NoError(t, submitter.err)
	require.Equal(t, gin.H{"indexed": 2}, submitter.result)
	require.Equal(t, http.StatusAccepted, call(http.MethodPost, "/reset", ""))
	require.Equal(t, 2, invalidated)
	require.Equal(t, http.StatusOK, call(http.MethodGet, "/", ""))
	require.Equal(t, http.StatusBadRequest, call(http.MethodPatch, "/weight", `{"weight":2}`))

	knowledge.err = errors.New("no knowledge base")
	call(http.MethodPost, "/reindex", "")
	require.ErrorIs(t, submitter.err, knowledge.err)
	require.Equal(t, 2, invalidated, "nothing changed")

	require.NoError(t, db.Close())
	knowledge.err = nil
	call(http.MethodPost, "/reindex", "")
	require.Error(t, submitter.err)
	for path, method := range map[string]string{"/": http.MethodGet, "/reset": http.MethodPost, "/weight": http.MethodPatch} {
		require.Equal(t, http.StatusInternalServerError, call(method, path, `{"weight":0.5}`), path)
	}
}
