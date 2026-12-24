package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGeminiGenerateSuccess(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Fatalf("expected POST request")
		}
		if got := r.Header.Get("x-goog-api-key"); got != "secret" {
			t.Fatalf("expected API key header, got %q", got)
		}
		if got := r.URL.Query().Get("key"); got != "" {
			t.Fatalf("API key must not be sent in query string")
		}
		response := map[string]any{
			"candidates": []any{
				map[string]any{
					"content": map[string]any{
						"parts": []any{map[string]any{"text": "Hello"}},
					},
				},
			},
		}
		_ = json.NewEncoder(w).Encode(response)
	})
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)

	gemini := NewGemini("secret", "custom-model")
	gemini.Endpoint = server.URL
	gemini.Client = server.Client()

	resp, err := gemini.Generate(context.Background(), Request{Messages: UserRequest("Hi").Messages, MaxTokens: 16})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if resp.Text != "Hello" {
		t.Fatalf("expected response text, got %q", resp.Text)
	}
}

func TestGeminiGenerateHandlesEmptyResponse(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{}})
	})
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)

	gemini := NewGemini("secret", "")
	gemini.Endpoint = server.URL
	gemini.Client = server.Client()

	if _, err := gemini.Generate(context.Background(), UserRequest("Hi")); err == nil {
		t.Fatalf("expected error for empty response")
	}
}

func TestGeminiGenerateRequiresAPIKey(t *testing.T) {
	gemini := NewGemini("", "")
	if _, err := gemini.Generate(context.Background(), UserRequest("Hi")); err == nil {
		t.Fatalf("expected missing key error")
	}
}

func TestGeminiGenerateJoinsNonThoughtParts(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		response := map[string]any{
			"candidates": []any{
				map[string]any{
					"content": map[string]any{
						"parts": []any{
							map[string]any{"text": "internal reasoning", "thought": true},
							map[string]any{"text": "Hello, "},
							map[string]any{"text": "world!"},
						},
					},
					"finishReason": "STOP",
				},
			},
		}
		_ = json.NewEncoder(w).Encode(response)
	})
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)

	gemini := NewGemini("secret", "")
	gemini.Endpoint = server.URL
	gemini.Client = server.Client()

	resp, err := gemini.Generate(context.Background(), UserRequest("Hi"))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if resp.Text != "Hello, world!" {
		t.Fatalf("expected joined non-thought text, got %q", resp.Text)
	}
}
