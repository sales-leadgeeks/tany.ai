package embedding

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestUpdateWeightAcceptsZero(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &memoryRepo{}
	service, err := NewService(context.Background(), repo, &stubProvider{}, Options{Enabled: true, Dimension: 3})
	require.NoError(t, err)

	router := gin.New()
	router.PATCH("/weight", NewHandler(service, nil, nil, nil).UpdateWeight)
	req := httptest.NewRequest(http.MethodPatch, "/weight", bytes.NewBufferString(`{"weight":0}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.InDelta(t, 0, service.Weight(), 1e-9)
}
