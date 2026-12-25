package ai_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
)

// Leapcell answers in one piece, so it is not part of the streaming contract.
func TestLeapcell(t *testing.T) {
	status, answer := http.StatusOK, `{"answer":"Halo!"}`
	var sent map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/chat", r.URL.Path)
		require.Equal(t, "Bearer secret", r.Header.Get("Authorization"))
		require.NoError(t, json.NewDecoder(r.Body).Decode(&sent))
		w.WriteHeader(status)
		_, _ = io.WriteString(w, answer)
	}))
	defer server.Close()
	provider := ai.NewLeapcell(" secret ", "project", "table")
	provider.Endpoint = server.URL + "/"
	temperature := 0.2
	request := ai.Request{
		System:      "Be brief.",
		Messages:    []ai.Message{{Role: ai.RoleUser, Content: "Hi"}, {Role: ai.RoleAssistant, Content: "Hello"}, {Role: ai.RoleUser, Content: "Price?"}},
		Temperature: &temperature,
		MaxTokens:   50,
	}

	response, err := provider.Generate(context.Background(), request)
	require.NoError(t, err)
	require.Equal(t, "Halo!", response.Text)
	require.Equal(t, ai.FinishStop, response.FinishReason)
	require.Equal(t, "Be brief.\n\nuser: Hi\nassistant: Hello\nuser: Price?", sent["question"])
	require.Equal(t, map[string]any{"max_tokens": 50.0, "temperature": 0.2}, sent["config"])
	require.Equal(t, []any{"project", "table"}, []any{sent["project_id"], sent["table_id"]})

	answer = `not JSON`
	_, err = provider.Generate(context.Background(), request)
	require.ErrorContains(t, err, "decode")

	status, answer = http.StatusTooManyRequests, `{"error":"slow down"}`
	_, err = provider.Generate(context.Background(), request)
	var failure *ai.APIError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, http.StatusTooManyRequests, failure.Status)
	require.NotContains(t, err.Error(), "secret")

	server.Close()
	_, err = provider.Generate(context.Background(), request)
	require.ErrorContains(t, err, "send request")
}

func TestLeapcellNeedsItsSettings(t *testing.T) {
	request := ai.Request{Messages: []ai.Message{{Role: ai.RoleUser, Content: "Hi"}}}
	for _, provider := range []*ai.Leapcell{nil, ai.NewLeapcell("", "p", "t"), ai.NewLeapcell("k", "", "t"), ai.NewLeapcell("k", "p", " ")} {
		_, err := provider.Generate(context.Background(), request)
		require.Error(t, err)
	}
	_, err := ai.NewLeapcell("k", "p", "t").Generate(context.Background(), ai.Request{})
	require.Error(t, err)
}
