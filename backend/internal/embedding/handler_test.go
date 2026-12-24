package embedding

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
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
