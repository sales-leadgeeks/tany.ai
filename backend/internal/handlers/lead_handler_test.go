package handlers

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

type leadStoreStub struct {
	leads []models.Lead
	err   error
}

func (s *leadStoreStub) Create(_ context.Context, lead models.Lead) (models.Lead, error) {
	if s.err != nil {
		return models.Lead{}, s.err
	}
	s.leads = append(s.leads, lead)
	return lead, nil
}

type eventStub struct {
	events []analytics.RecordEventInput
	err    error
}

func (s *eventStub) RecordEvent(_ context.Context, input analytics.RecordEventInput) error {
	s.events = append(s.events, input)
	return s.err
}

func postLead(store *leadStoreStub, events *eventStub, body string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.POST("/leads", NewLeadHandler(store, events).Create)
	res := httptest.NewRecorder()
	engine.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/leads", strings.NewReader(body)))
	return res
}

const validLead = `{"name":" Siti  Aminah ","email":"siti@example.com","message":"Saya butuh website baru."}`

func TestCreateLead(t *testing.T) {
	store, events := &leadStoreStub{}, &eventStub{}
	res := postLead(store, events, validLead)
	require.Equal(t, http.StatusCreated, res.Code, res.Body.String())
	require.Equal(t, []models.Lead{{Name: "Siti Aminah", Email: "siti@example.com", Message: "Saya butuh website baru.", Source: "contact_form"}}, store.leads)
	require.Len(t, events.events, 1)
	require.Equal(t, "lead", events.events[0].Type)
	require.Nil(t, events.events[0].Metadata, "analytics must not receive contact details")
}

func TestCreateLeadReportsEveryInvalidField(t *testing.T) {
	store := &leadStoreStub{}
	res := postLead(store, &eventStub{}, `{"name":"S","email":"Siti <siti@example.com>","message":"hai"}`)
	require.Equal(t, http.StatusBadRequest, res.Code)
	for _, field := range []string{`"name"`, `"email"`, `"message"`} {
		require.Contains(t, res.Body.String(), field)
	}
	require.Equal(t, http.StatusBadRequest, postLead(store, &eventStub{}, `{`).Code)
	require.Equal(t, http.StatusBadRequest, postLead(store, &eventStub{}, `{"message":"`+strings.Repeat("x", 40<<10)+`"}`).Code)
	require.Empty(t, store.leads)
}

func TestCreateLeadIgnoresBots(t *testing.T) {
	store := &leadStoreStub{}
	res := postLead(store, &eventStub{}, strings.Replace(validLead, "{", `{"website":"http://spam",`, 1))
	require.Equal(t, http.StatusCreated, res.Code)
	require.Empty(t, store.leads)
}

func TestCreateLeadFailures(t *testing.T) {
	require.Equal(t, http.StatusInternalServerError, postLead(&leadStoreStub{err: errors.New("down")}, &eventStub{}, validLead).Code)
	// Analytics problems never lose a lead.
	store := &leadStoreStub{}
	require.Equal(t, http.StatusCreated, postLead(store, &eventStub{err: errors.New("down")}, validLead).Code)
	require.Len(t, store.leads, 1)
}
