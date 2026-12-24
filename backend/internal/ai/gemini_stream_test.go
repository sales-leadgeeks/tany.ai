package ai_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/tanydotai/tanyai/backend/internal/ai"
)

func TestGeminiStreamGenerate(t *testing.T) {
	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.Contains(r.URL.Path, "streamGenerateContent") {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		if r.URL.Query().Get("alt") != "sse" {
			t.Errorf("expected alt=sse query param")
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)

		events := []string{
			`data: {"candidates":[{"content":{"parts":[{"text":"Hello, "}]}}]}`,
			`data: {"candidates":[{"content":{"parts":[{"text":"world!"}]}}]}`,
			`data: {"candidates":[{"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15}}`,
		}
		for _, e := range events {
			fmt.Fprintf(w, "%s\n\n", e)
			w.(http.Flusher).Flush()
		}
	}))
	defer mockServer.Close()

	g := ai.NewGemini("test-key", "test-model")
	g.Endpoint = mockServer.URL
	g.Client = mockServer.Client()

	ch, err := g.StreamGenerate(context.Background(), ai.UserRequest("test"))
	if err != nil {
		t.Fatalf("StreamGenerate failed: %v", err)
	}

	chunks := []ai.StreamChunk{}
	for chunk := range ch {
		chunks = append(chunks, chunk)
	}

	if len(chunks) != 3 {
		t.Fatalf("expected 3 chunks, got %d", len(chunks))
	}

	if chunks[0].Text != "Hello, " {
		t.Errorf("chunk 0 text = %q", chunks[0].Text)
	}
	if chunks[1].Text != "world!" {
		t.Errorf("chunk 1 text = %q", chunks[1].Text)
	}
	if !chunks[2].Done {
		t.Errorf("expected chunk 2 to be done")
	}
	if chunks[2].Usage == nil {
		t.Fatalf("expected usage metadata on final chunk")
	}
	if chunks[2].Usage.PromptTokens != 10 {
		t.Errorf("expected prompt tokens 10, got %d", chunks[2].Usage.PromptTokens)
	}
}

func TestGeminiStreamGenerateContextCancel(t *testing.T) {
	readyCh := make(chan struct{})
	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		fmt.Fprintf(w, "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Hello\"}]}}]}\n\n")
		w.(http.Flusher).Flush()
		<-readyCh // wait until client cancels context
	}))
	defer mockServer.Close()
	defer close(readyCh)

	g := ai.NewGemini("test-key", "test-model")
	g.Endpoint = mockServer.URL
	g.Client = mockServer.Client()

	ctx, cancel := context.WithCancel(context.Background())
	ch, err := g.StreamGenerate(ctx, ai.UserRequest("test"))
	if err != nil {
		t.Fatalf("StreamGenerate failed: %v", err)
	}

	chunk1 := <-ch
	if chunk1.Text != "Hello" {
		t.Errorf("unexpected text: %s", chunk1.Text)
	}
	cancel() // trigger cancellation

	// drain the channel, it should close
	count := 0
	for range ch {
		count++
	}
	if count > 0 {
		t.Errorf("expected no more chunks, got %d", count)
	}
}

// streamServer serves the given SSE events and returns a Gemini client wired to it.
func streamServer(t *testing.T, events []string) *ai.Gemini {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		for _, e := range events {
			fmt.Fprintf(w, "%s\n\n", e)
			w.(http.Flusher).Flush()
		}
	}))
	t.Cleanup(srv.Close)
	g := ai.NewGemini("test-key", "test-model")
	g.Endpoint = srv.URL
	g.Client = srv.Client()
	return g
}

func collect(t *testing.T, g *ai.Gemini, req ai.Request) []ai.StreamChunk {
	t.Helper()
	ch, err := g.StreamGenerate(context.Background(), req)
	if err != nil {
		t.Fatalf("StreamGenerate failed: %v", err)
	}
	var chunks []ai.StreamChunk
	for c := range ch {
		chunks = append(chunks, c)
	}
	return chunks
}

// splitChunks separates text chunks from the terminal chunk and fails if the
// stream does not end with exactly one terminal chunk.
func splitChunks(t *testing.T, chunks []ai.StreamChunk) ([]string, ai.StreamChunk) {
	t.Helper()
	if len(chunks) == 0 {
		t.Fatalf("expected at least one chunk")
	}
	var texts []string
	for i, c := range chunks[:len(chunks)-1] {
		if c.Done || c.Err != nil {
			t.Fatalf("chunk %d is terminal before the end: %+v", i, c)
		}
		texts = append(texts, c.Text)
	}
	last := chunks[len(chunks)-1]
	if !last.Done && last.Err == nil {
		t.Fatalf("last chunk is not terminal: %+v", last)
	}
	if last.Text != "" {
		t.Fatalf("terminal chunk carries text %q", last.Text)
	}
	return texts, last
}

func TestGeminiStreamUsageOnEveryEvent(t *testing.T) {
	g := streamServer(t, []string{
		`data: {"candidates":[{"content":{"parts":[{"text":"Halo! "}]}}],"usageMetadata":{"promptTokenCount":106,"candidatesTokenCount":6,"totalTokenCount":112}}`,
		`data: {"candidates":[{"content":{"parts":[{"text":"Saya John Doe. "}]}}],"usageMetadata":{"promptTokenCount":106,"candidatesTokenCount":20,"totalTokenCount":126}}`,
		`data: {"candidates":[{"content":{"parts":[{"text":"Ada yang bisa dibantu?"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":106,"candidatesTokenCount":48,"totalTokenCount":410,"thoughtsTokenCount":256}}`,
	})

	texts, last := splitChunks(t, collect(t, g, ai.UserRequest("hi")))
	want := []string{"Halo! ", "Saya John Doe. ", "Ada yang bisa dibantu?"}
	if strings.Join(texts, "|") != strings.Join(want, "|") {
		t.Fatalf("texts = %q, want %q", texts, want)
	}
	if !last.Done || last.Err != nil {
		t.Fatalf("expected done chunk without error, got %+v", last)
	}
	if last.FinishReason != "STOP" {
		t.Errorf("FinishReason = %q, want STOP", last.FinishReason)
	}
	if last.Usage == nil || last.Usage.CompletionTokens != 48 || last.Usage.TotalTokens != 410 {
		t.Errorf("unexpected usage: %+v", last.Usage)
	}
}

func TestGeminiStreamJoinsNonThoughtParts(t *testing.T) {
	g := streamServer(t, []string{
		`data: {"candidates":[{"content":{"parts":[{"text":"thinking hard","thought":true},{"text":"Hello, "},{"text":"world!"}]}}]}`,
		`data: {"candidates":[{"finishReason":"STOP"}]}`,
	})

	texts, last := splitChunks(t, collect(t, g, ai.UserRequest("hi")))
	if len(texts) != 1 || texts[0] != "Hello, world!" {
		t.Fatalf("texts = %q, want [\"Hello, world!\"]", texts)
	}
	if !last.Done {
		t.Fatalf("expected done, got %+v", last)
	}
}

func TestGeminiStreamLongLine(t *testing.T) {
	long := strings.Repeat("a", 100<<10)
	g := streamServer(t, []string{
		`data: {"candidates":[{"content":{"parts":[{"text":"` + long + `"}]}}]}`,
		`data: {"candidates":[{"finishReason":"STOP"}]}`,
	})

	texts, last := splitChunks(t, collect(t, g, ai.UserRequest("hi")))
	if len(texts) != 1 || texts[0] != long {
		t.Fatalf("expected one %d-byte text chunk, got %d chunks", len(long), len(texts))
	}
	if !last.Done || last.Err != nil {
		t.Fatalf("expected done chunk, got %+v", last)
	}
}

func TestGeminiStreamEOFWithoutFinishReason(t *testing.T) {
	g := streamServer(t, []string{
		`data: {"candidates":[{"content":{"parts":[{"text":"Hello, "}]}}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":2,"totalTokenCount":12}}`,
		`data: {"candidates":[{"content":{"parts":[{"text":"wor"}]}}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":4,"totalTokenCount":14}}`,
	})

	texts, last := splitChunks(t, collect(t, g, ai.UserRequest("hi")))
	if strings.Join(texts, "") != "Hello, wor" {
		t.Fatalf("texts = %q", texts)
	}
	if last.Done {
		t.Fatalf("expected error chunk, got done: %+v", last)
	}
	if !errors.Is(last.Err, ai.ErrStreamIncomplete) {
		t.Errorf("Err = %v, want ErrStreamIncomplete", last.Err)
	}
	if last.Usage == nil || last.Usage.CompletionTokens != 4 || last.Usage.TotalTokens != 14 {
		t.Errorf("expected latest usage on error chunk, got %+v", last.Usage)
	}
}

func TestGeminiStreamConnectionDropped(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, buf, err := w.(http.Hijacker).Hijack()
		if err != nil {
			t.Errorf("hijack failed: %v", err)
			return
		}
		defer conn.Close()
		event := "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"partial\"}]}}]}\n\n"
		fmt.Fprintf(buf, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n")
		fmt.Fprintf(buf, "%x\r\n%s\r\n", len(event), event)
		_ = buf.Flush()
		// Close without the terminating zero-length chunk.
	}))
	defer srv.Close()

	g := ai.NewGemini("test-key", "test-model")
	g.Endpoint = srv.URL
	g.Client = srv.Client()

	texts, last := splitChunks(t, collect(t, g, ai.UserRequest("hi")))
	if strings.Join(texts, "") != "partial" {
		t.Fatalf("texts = %q", texts)
	}
	if last.Err == nil || last.Done {
		t.Fatalf("expected error chunk, got %+v", last)
	}
	if errors.Is(last.Err, ai.ErrStreamIncomplete) {
		t.Errorf("expected a read error, got %v", last.Err)
	}
}

func TestGeminiStreamTrailingUsageOnlyEvent(t *testing.T) {
	g := streamServer(t, []string{
		`data: {"candidates":[{"content":{"parts":[{"text":"Hi"}]}}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":1,"totalTokenCount":11}}`,
		`data: {"candidates":[{"content":{"parts":[{"text":" there"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":2,"totalTokenCount":12}}`,
		`data: {"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":3,"totalTokenCount":99}}`,
	})

	texts, last := splitChunks(t, collect(t, g, ai.UserRequest("hi")))
	if strings.Join(texts, "") != "Hi there" {
		t.Fatalf("texts = %q", texts)
	}
	if !last.Done || last.FinishReason != "STOP" {
		t.Fatalf("expected done STOP, got %+v", last)
	}
	if last.Usage == nil || last.Usage.CompletionTokens != 3 || last.Usage.TotalTokens != 99 {
		t.Errorf("expected usage from trailing event, got %+v", last.Usage)
	}
}

func TestGeminiStreamRequestBody(t *testing.T) {
	var body []byte
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ = io.ReadAll(r.Body)
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		fmt.Fprint(w, "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"ok\"}]},\"finishReason\":\"STOP\"}]}\n\n")
	}))
	defer srv.Close()

	g := ai.NewGemini("test-key", "test-model")
	g.Endpoint = srv.URL
	g.Client = srv.Client()

	collect(t, g, ai.Request{Messages: ai.UserRequest("hi").Messages, MaxTokens: 2048})

	var decoded struct {
		GenerationConfig map[string]any `json:"generationConfig"`
	}
	if err := json.Unmarshal(body, &decoded); err != nil {
		t.Fatalf("decode request body: %v", err)
	}
	if got, ok := decoded.GenerationConfig["maxOutputTokens"].(float64); !ok || int(got) != 2048 {
		t.Errorf("maxOutputTokens = %v, want 2048", decoded.GenerationConfig["maxOutputTokens"])
	}
	if strings.Contains(string(body), "thinkingConfig") {
		t.Errorf("request body must not contain thinkingConfig: %s", body)
	}
}
