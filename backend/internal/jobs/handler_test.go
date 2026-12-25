package jobs

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestRespondSubmitted(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, test := range []struct {
		err    error
		status int
		body   string
	}{
		{nil, http.StatusAccepted, `"status":"running"`},
		{ErrActive, http.StatusConflict, "already running"},
		{errors.New("password=hunter2"), http.StatusInternalServerError, "failed to start the job"},
	} {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPost, "/", nil)
		RespondSubmitted(c, Job{Kind: KindReindex, Status: StatusRunning}, test.err)
		require.Equal(t, test.status, recorder.Code)
		require.Contains(t, recorder.Body.String(), test.body)
		require.NotContains(t, recorder.Body.String(), "hunter2")
	}
}

func TestGetTellsAnUnknownJobFromABrokenDatabase(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testdb.New(t)
	router := gin.New()
	router.Use(testdb.Tenant())
	router.GET("/jobs/:id", NewHandler(NewManager(db)).Get)
	get := func(id string) int {
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/jobs/"+id, nil))
		return recorder.Code
	}
	require.Equal(t, http.StatusBadRequest, get("x"))
	require.Equal(t, http.StatusNotFound, get(uuid.NewString()))
	require.NoError(t, db.Close())
	require.Equal(t, http.StatusInternalServerError, get(uuid.NewString()))
}
