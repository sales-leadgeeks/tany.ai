package ai

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/requestid"
)

const (
	defaultGeminiEndpoint = "https://generativelanguage.googleapis.com"
	defaultGeminiModel    = "gemini-2.5-pro"

	// maxStreamLineBytes caps a single SSE line from the stream endpoint.
	maxStreamLineBytes = 4 << 20
)

// geminiPart is a content part returned by Gemini.
type geminiPart struct {
	Text    string `json:"text"`
	Thought bool   `json:"thought"`
}

// joinTextParts concatenates the text of every part that is not a thought.
func joinTextParts(parts []geminiPart) string {
	var b strings.Builder
	for _, p := range parts {
		if p.Thought {
			continue
		}
		b.WriteString(p.Text)
	}
	return b.String()
}

// Gemini implements the Provider interface using Google Gemini's REST API.
type Gemini struct {
	Key      string
	Model    string
	Client   *http.Client
	Endpoint string
}

// NewGemini constructs a Gemini provider with the supplied API key and model.
func NewGemini(key, model string) *Gemini {
	model = strings.TrimSpace(model)
	if model == "" {
		model = defaultGeminiModel
	}

	return &Gemini{
		Key:      strings.TrimSpace(key),
		Model:    model,
		Client:   &http.Client{Timeout: 15 * time.Second},
		Endpoint: defaultGeminiEndpoint,
	}
}

// geminiPayload builds the request body shared by both endpoints.
func geminiPayload(r Request) map[string]any {
	maxTokens := r.MaxTokens
	if maxTokens <= 0 {
		maxTokens = 512
	}
	temperature := r.Temperature
	if temperature <= 0 {
		temperature = 0.4
	}

	contents := make([]any, 0, len(r.Messages))
	for _, message := range r.Messages {
		role := "user"
		if message.Role == RoleAssistant {
			role = "model"
		}
		contents = append(contents, map[string]any{
			"role":  role,
			"parts": []any{map[string]any{"text": message.Content}},
		})
	}
	payload := map[string]any{
		"contents": contents,
		"generationConfig": map[string]any{
			"temperature":     temperature,
			"maxOutputTokens": maxTokens,
			"candidateCount":  1,
			"topP":            0.8,
			"topK":            20,
		},
	}
	if r.System != "" {
		payload["systemInstruction"] = map[string]any{
			"parts": []any{map[string]any{"text": r.System}},
		}
	}
	return payload
}

// Generate invokes the Gemini API to create a text response.
func (g *Gemini) Generate(ctx context.Context, r Request) (Response, error) {
	if err := r.Validate(); err != nil {
		return Response{}, err
	}
	if g == nil {
		return Response{}, errors.New("gemini provider is not configured")
	}
	if strings.TrimSpace(g.Key) == "" {
		return Response{}, errors.New("missing GOOGLE_GENAI_API_KEY")
	}

	body, err := json.Marshal(geminiPayload(r))
	if err != nil {
		return Response{}, fmt.Errorf("failed to encode request: %w", err)
	}

	endpoint := g.Endpoint
	if endpoint == "" {
		endpoint = defaultGeminiEndpoint
	}
	endpoint = strings.TrimSuffix(endpoint, "/")

	apiURL := fmt.Sprintf("%s/v1beta/models/%s:generateContent", endpoint, g.Model)
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		apiURL,
		bytes.NewReader(body),
	)
	if err != nil {
		return Response{}, fmt.Errorf("failed to create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", g.Key)

	client := g.Client
	if client == nil {
		client = http.DefaultClient
	}

	started := time.Now()
	requestID := requestid.FromContext(ctx)
	if requestID == "" {
		requestID = uuid.NewString()
	}
	resp, err := client.Do(req)
	if err != nil {
		slog.Warn("gemini_generation_failed", "model", g.Model, "request_id", requestID, "latency_ms", time.Since(started).Milliseconds(), "error", err)
		return Response{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 8<<10))
		slog.Warn("gemini_generation_failed", "model", g.Model, "request_id", requestID, "latency_ms", time.Since(started).Milliseconds(), "status", resp.StatusCode)
		return Response{}, fmt.Errorf(
			"gemini request failed: status=%d",
			resp.StatusCode,
		)
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return Response{}, fmt.Errorf("failed to read response body: %w", err)
	}

	var decoded struct {
		Error struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			Status  string `json:"status"`
		} `json:"error"`
		Candidates []struct {
			Content struct {
				Parts []geminiPart `json:"parts"`
			} `json:"content"`
			FinishReason string `json:"finishReason"`
		} `json:"candidates"`
		UsageMetadata struct {
			PromptTokenCount     int `json:"promptTokenCount"`
			CandidatesTokenCount int `json:"candidatesTokenCount"`
			TotalTokenCount      int `json:"totalTokenCount"`
			ThoughtsTokenCount   int `json:"thoughtsTokenCount"`
		} `json:"usageMetadata"`
	}

	if err := json.NewDecoder(bytes.NewReader(bodyBytes)).Decode(&decoded); err != nil {
		return Response{}, fmt.Errorf("failed to decode gemini response: %w", err)
	}

	if decoded.Error.Message != "" {
		slog.Warn("gemini_generation_failed", "model", g.Model, "request_id", requestID, "latency_ms", time.Since(started).Milliseconds(), "status", decoded.Error.Status)
		return Response{}, fmt.Errorf("gemini API error: %s", decoded.Error.Message)
	}

	if len(decoded.Candidates) == 0 || len(decoded.Candidates[0].Content.Parts) == 0 {
		return Response{}, errors.New("empty response from gemini")
	}

	text := strings.TrimSpace(joinTextParts(decoded.Candidates[0].Content.Parts))
	if text == "" {
		return Response{}, errors.New("empty response from gemini")
	}

	slog.Info("gemini_generation_completed",
		"model", g.Model,
		"request_id", requestID,
		"latency_ms", time.Since(started).Milliseconds(),
		"finish_reason", finishReasonOrNone(decoded.Candidates[0].FinishReason),
		"prompt_tokens", decoded.UsageMetadata.PromptTokenCount,
		"candidate_tokens", decoded.UsageMetadata.CandidatesTokenCount,
		"thoughts_tokens", decoded.UsageMetadata.ThoughtsTokenCount,
		"total_tokens", decoded.UsageMetadata.TotalTokenCount,
	)

	return Response{
		Text: text,
		Usage: Usage{
			PromptTokens:     decoded.UsageMetadata.PromptTokenCount,
			CompletionTokens: decoded.UsageMetadata.CandidatesTokenCount,
			ThoughtTokens:    decoded.UsageMetadata.ThoughtsTokenCount,
			TotalTokens:      decoded.UsageMetadata.TotalTokenCount,
		},
		FinishReason: decoded.Candidates[0].FinishReason,
	}, nil
}

// StreamGenerate invokes the Gemini API to stream a text response.
func (g *Gemini) StreamGenerate(ctx context.Context, r Request) (<-chan StreamChunk, error) {
	if err := r.Validate(); err != nil {
		return nil, err
	}
	if g == nil {
		return nil, errors.New("gemini provider is not configured")
	}
	if strings.TrimSpace(g.Key) == "" {
		return nil, errors.New("missing GOOGLE_GENAI_API_KEY")
	}

	body, err := json.Marshal(geminiPayload(r))
	if err != nil {
		return nil, fmt.Errorf("failed to encode request: %w", err)
	}

	endpoint := g.Endpoint
	if endpoint == "" {
		endpoint = defaultGeminiEndpoint
	}
	endpoint = strings.TrimSuffix(endpoint, "/")

	apiURL := fmt.Sprintf("%s/v1beta/models/%s:streamGenerateContent?alt=sse", endpoint, g.Model)
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		apiURL,
		bytes.NewReader(body),
	)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", g.Key)

	client := g.Client
	if client == nil {
		client = http.DefaultClient
	}

	streamClient := *client
	streamClient.Timeout = 60 * time.Second

	started := time.Now()
	requestID := requestid.FromContext(ctx)
	if requestID == "" {
		requestID = uuid.NewString()
	}
	resp, err := streamClient.Do(req)
	if err != nil {
		slog.Warn("gemini_stream_failed", "model", g.Model, "request_id", requestID, "latency_ms", time.Since(started).Milliseconds(), "error", err)
		return nil, err
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		defer resp.Body.Close()
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 8<<10))
		slog.Warn("gemini_stream_failed", "model", g.Model, "request_id", requestID, "latency_ms", time.Since(started).Milliseconds(), "status", resp.StatusCode)
		return nil, fmt.Errorf("gemini stream request failed: status=%d", resp.StatusCode)
	}

	ch := make(chan StreamChunk)

	go g.readStream(ctx, resp.Body, ch, requestID, started)

	return ch, nil
}

// streamEvent is one decoded SSE event from streamGenerateContent.
type streamEvent struct {
	Candidates []struct {
		Content struct {
			Parts []geminiPart `json:"parts"`
		} `json:"content"`
		FinishReason string `json:"finishReason"`
	} `json:"candidates"`
	UsageMetadata *struct {
		PromptTokenCount     int `json:"promptTokenCount"`
		CandidatesTokenCount int `json:"candidatesTokenCount"`
		TotalTokenCount      int `json:"totalTokenCount"`
		ThoughtsTokenCount   int `json:"thoughtsTokenCount"`
	} `json:"usageMetadata"`
	PromptFeedback *struct {
		BlockReason string `json:"blockReason"`
	} `json:"promptFeedback"`
}

// readStream reads the SSE body to EOF, forwards text chunks and finishes
// with exactly one terminal chunk (Done or Err), unless ctx is cancelled.
func (g *Gemini) readStream(ctx context.Context, body io.ReadCloser, ch chan<- StreamChunk, requestID string, started time.Time) {
	defer body.Close()
	defer close(ch)

	var (
		finishReason string
		usage        *Usage
		malformed    int
	)

	logCompleted := func(err error) {
		var promptTokens, candidateTokens, thoughts, totalTokens int
		if usage != nil {
			promptTokens = usage.PromptTokens
			candidateTokens = usage.CompletionTokens
			thoughts = usage.ThoughtTokens
			totalTokens = usage.TotalTokens
		}
		attrs := []any{
			"model", g.Model,
			"request_id", requestID,
			"latency_ms", time.Since(started).Milliseconds(),
			"finish_reason", finishReasonOrNone(finishReason),
			"prompt_tokens", promptTokens,
			"candidate_tokens", candidateTokens,
			"thoughts_tokens", thoughts,
			"total_tokens", totalTokens,
			"malformed_events", malformed,
		}
		if err != nil {
			attrs = append(attrs, "error", err)
			slog.Warn("gemini_stream_completed", attrs...)
			return
		}
		slog.Info("gemini_stream_completed", attrs...)
	}

	send := func(chunk StreamChunk) bool {
		select {
		case <-ctx.Done():
			return false
		case ch <- chunk:
			return true
		}
	}

	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 0, 64<<10), maxStreamLineBytes)

	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" || data == "[DONE]" {
			continue
		}

		var event streamEvent
		if err := json.Unmarshal([]byte(data), &event); err != nil {
			malformed++
			continue
		}

		if event.UsageMetadata != nil {
			usage = &Usage{
				PromptTokens:     event.UsageMetadata.PromptTokenCount,
				CompletionTokens: event.UsageMetadata.CandidatesTokenCount,
				ThoughtTokens:    event.UsageMetadata.ThoughtsTokenCount,
				TotalTokens:      event.UsageMetadata.TotalTokenCount,
			}
		}

		if len(event.Candidates) == 0 {
			if event.PromptFeedback != nil && event.PromptFeedback.BlockReason != "" {
				slog.Warn("gemini_stream_prompt_blocked",
					"model", g.Model,
					"request_id", requestID,
					"block_reason", event.PromptFeedback.BlockReason,
				)
			}
			continue
		}

		candidate := event.Candidates[0]
		if candidate.FinishReason != "" {
			finishReason = candidate.FinishReason
		}

		if text := joinTextParts(candidate.Content.Parts); text != "" {
			if !send(StreamChunk{Text: text}) {
				logCompleted(ctx.Err())
				return
			}
		}
	}

	scanErr := scanner.Err()

	// A cancelled request gets no terminal chunk, so no send races ctx.Done().
	if ctxErr := ctx.Err(); ctxErr != nil {
		logCompleted(ctxErr)
		return
	}

	if finishReason != "" {
		if scanErr != nil {
			slog.Warn("gemini_stream_read_error_after_finish",
				"model", g.Model,
				"request_id", requestID,
				"error", scanErr,
			)
		}
		logCompleted(nil)
		send(StreamChunk{Done: true, FinishReason: finishReason, Usage: usage})
		return
	}

	streamErr := ErrStreamIncomplete
	if scanErr != nil {
		streamErr = fmt.Errorf("reading gemini stream: %w", scanErr)
	}
	logCompleted(streamErr)
	send(StreamChunk{Err: streamErr, Usage: usage})
}

func finishReasonOrNone(reason string) string {
	if reason == "" {
		return "none"
	}
	return reason
}
