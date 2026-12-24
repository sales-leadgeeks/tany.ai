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

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
)

// dialect holds recorded answers of one provider, so that every provider can be
// held to the same contract.
type dialect struct {
	name string
	open func(ai.Options) *ai.Client
	path string
	// key is the header that carries the API key.
	key [2]string

	hello    []string // "Hello, " and "world!", with hidden reasoning if possible
	stop     []string // the end of a complete answer: 10 tokens in, 5 out
	length   []string // the end of an answer that was cut off
	filtered []string // the end of an answer that was refused
	broken   []string // an error in the middle of the stream
	thoughts int      // reasoning tokens in stop
	cached   int      // cached input tokens in stop

	errorBody string
}

func sse(events ...string) []string {
	lines := make([]string, len(events))
	for i, event := range events {
		lines[i] = "data: " + event + "\n"
	}
	return lines
}

var dialects = []dialect{
	{
		name: ai.ProviderGemini,
		open: ai.NewGemini,
		path: "/v1beta/models/some-model:streamGenerateContent?alt=sse",
		key:  [2]string{"X-Goog-Api-Key", "secret"},
		hello: sse(
			`{"candidates":[{"content":{"parts":[{"text":"Let me think","thought":true},{"text":"Hello, "}]}}]}`,
			`{"candidates":[{"content":{"parts":[{"text":"wor"},{"text":"ld!"}]}}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":3}}`,
		),
		// The last counts arrive after the finish reason.
		stop: sse(
			`{"candidates":[{"content":{"parts":[]},"finishReason":"STOP"}]}`,
			`{"usageMetadata":{"promptTokenCount":10,"cachedContentTokenCount":4,"candidatesTokenCount":5,"thoughtsTokenCount":7,"totalTokenCount":22}}`,
		),
		length:   sse(`{"candidates":[{"finishReason":"MAX_TOKENS"}]}`),
		filtered: sse(`{"candidates":[{"finishReason":"SAFETY"}]}`),
		broken:   sse(`{"error":{"code":503,"message":"overloaded","status":"UNAVAILABLE"}}`),
		thoughts: 7, cached: 4,
		errorBody: `{"error":{"code":400,"message":"bad model","status":"INVALID_ARGUMENT"}}`,
	},
	{
		name: ai.ProviderOpenAI,
		open: ai.NewOpenAI,
		path: "/responses",
		key:  [2]string{"Authorization", "Bearer secret"},
		hello: append(
			// Real streams name the event on its own line.
			[]string{"event: response.created\n"},
			sse(
				`{"type":"response.created","response":{"status":"in_progress","usage":null}}`,
				`{"type":"response.reasoning_summary_text.delta","delta":"Let me think"}`,
				`{"type":"response.output_text.delta","delta":"Hello, "}`,
				`{"type":"response.output_text.delta","delta":"world!"}`,
				`{"type":"response.output_text.done","text":"Hello, world!"}`,
			)...),
		stop:     sse(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":10,"input_tokens_details":{"cached_tokens":4},"output_tokens":12,"output_tokens_details":{"reasoning_tokens":7},"total_tokens":22}}}`),
		length:   sse(`{"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}`),
		filtered: sse(`{"type":"response.incomplete","response":{"incomplete_details":{"reason":"content_filter"}}}`),
		broken:   sse(`{"type":"response.failed","response":{"error":{"code":"server_error","message":"overloaded"}}}`),
		thoughts: 7, cached: 4,
		errorBody: `{"error":{"message":"bad model","type":"invalid_request_error","code":"model_not_found"}}`,
	},
	{
		name: ai.ProviderAnthropic,
		open: ai.NewAnthropic,
		path: "/v1/messages",
		key:  [2]string{"X-Api-Key", "secret"},
		hello: sse(
			`{"type":"message_start","message":{"usage":{"input_tokens":6,"cache_read_input_tokens":4,"cache_creation_input_tokens":0,"output_tokens":1}}}`,
			`{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}`,
			`{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Let me think"}}`,
			`{"type":"ping"}`,
			`{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}`,
			`{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Hello, "}}`,
			`{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"world!"}}`,
		),
		stop: sse(
			`{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":12,"output_tokens_details":{"thinking_tokens":7}}}`,
			`{"type":"message_stop"}`,
		),
		length:   sse(`{"type":"message_delta","delta":{"stop_reason":"max_tokens"},"usage":{"output_tokens":12}}`, `{"type":"message_stop"}`),
		filtered: sse(`{"type":"message_delta","delta":{"stop_reason":"refusal"},"usage":{"output_tokens":12}}`, `{"type":"message_stop"}`),
		broken:   sse(`{"type":"error","error":{"type":"overloaded_error","message":"overloaded"}}`),
		thoughts: 7, cached: 4,
		errorBody: `{"type":"error","error":{"type":"not_found_error","message":"bad model"}}`,
	},
	{
		name: ai.ProviderOllama,
		open: ai.NewOllama,
		path: "/api/chat",
		key:  [2]string{"Authorization", "Bearer secret"},
		hello: []string{
			`{"message":{"role":"assistant","content":"","thinking":"Let me think"},"done":false}` + "\n",
			`{"message":{"role":"assistant","content":"Hello, "},"done":false}` + "\n",
			`{"message":{"role":"assistant","content":"world!"},"done":false}` + "\n",
		},
		stop:      []string{`{"message":{"role":"assistant","content":""},"done":true,"done_reason":"stop","prompt_eval_count":10,"eval_count":5}` + "\n"},
		length:    []string{`{"message":{"content":""},"done":true,"done_reason":"length"}` + "\n"},
		broken:    []string{`{"error":"overloaded"}` + "\n"},
		errorBody: `{"error":"bad model"}`,
	},
}

// serve answers every request with the given lines and returns a client for it.
func (d dialect) serve(t *testing.T, lines ...[]string) *ai.Client {
	t.Helper()
	return d.handle(t, func(w http.ResponseWriter, r *http.Request) {
		for _, group := range lines {
			for _, line := range group {
				fmt.Fprintf(w, "%s\n", line)
				w.(http.Flusher).Flush()
			}
		}
	})
}

func (d dialect) handle(t *testing.T, handler http.HandlerFunc) *ai.Client {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return d.open(ai.Options{Key: "secret", Model: "some-model", BaseURL: server.URL + "/"})
}

func eachDialect(t *testing.T, run func(t *testing.T, d dialect)) {
	for _, d := range dialects {
		t.Run(d.name, func(t *testing.T) { run(t, d) })
	}
}

// read collects a stream and checks that it ends with exactly one terminal chunk.
func read(t *testing.T, provider ai.StreamProvider) (texts []string, last ai.StreamChunk) {
	t.Helper()
	chunks, err := provider.StreamGenerate(t.Context(), ai.UserRequest("hi"))
	require.NoError(t, err)
	terminal := 0
	for chunk := range chunks {
		require.Zero(t, terminal, "a chunk follows the terminal one: %+v", chunk)
		if chunk.Done || chunk.Err != nil {
			require.Empty(t, chunk.Text, "the terminal chunk carries text")
			terminal++
			last = chunk
			continue
		}
		texts = append(texts, chunk.Text)
	}
	require.Equal(t, 1, terminal, "terminal chunks")
	require.False(t, last.Done && last.Err != nil, "both finished and failed")
	return texts, last
}

func TestStreamDeliversTextThenUsage(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		texts, last := read(t, d.serve(t, d.hello, d.stop))
		require.Equal(t, []string{"Hello, ", "world!"}, texts, "reasoning must stay hidden")
		require.NoError(t, last.Err)
		require.Equal(t, ai.FinishStop, last.FinishReason)
		require.Equal(t, ai.Source{Provider: d.name, Model: "some-model"}, last.Source)
		require.Equal(t, ai.Usage{
			PromptTokens:     10,
			CachedTokens:     d.cached,
			CompletionTokens: 5,
			ThoughtTokens:    d.thoughts,
			TotalTokens:      15 + d.thoughts,
		}, *last.Usage)
	})
}

func TestGenerateReturnsTheSameAnswer(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		resp, err := d.serve(t, d.hello, d.stop).Generate(t.Context(), ai.UserRequest("hi"))
		require.NoError(t, err)
		require.Equal(t, "Hello, world!", resp.Text)
		require.Equal(t, 10, resp.Usage.PromptTokens)
		require.Equal(t, d.name, resp.Source.Provider)

		_, err = d.serve(t, d.stop).Generate(t.Context(), ai.UserRequest("hi"))
		require.ErrorIs(t, err, ai.ErrEmptyAnswer)
	})
}

func TestStreamReportsWhyItStopped(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		_, last := read(t, d.serve(t, d.hello, d.length))
		require.Equal(t, ai.FinishLength, last.FinishReason)

		if d.filtered == nil {
			return
		}
		client := d.serve(t, d.filtered)
		texts, last := read(t, client)
		require.Empty(t, texts)
		require.Equal(t, ai.FinishFiltered, last.FinishReason)
		_, err := client.Generate(t.Context(), ai.UserRequest("hi"))
		require.ErrorIs(t, err, ai.ErrFiltered)
	})
}

func TestStreamReportsAnErrorAfterText(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		texts, last := read(t, d.serve(t, d.hello, d.broken, d.stop))
		require.Equal(t, "Hello, world!", strings.Join(texts, ""))
		var failure *ai.APIError
		require.ErrorAs(t, last.Err, &failure)
		require.Equal(t, "overloaded", failure.Message)
	})
}

func TestStreamThatEndsEarlyIsIncomplete(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		texts, last := read(t, d.serve(t, d.hello))
		require.Equal(t, "Hello, world!", strings.Join(texts, ""))
		require.ErrorIs(t, last.Err, ai.ErrStreamIncomplete)
	})
}

func TestStreamThatIsCutOffReportsTheReadError(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		client := d.handle(t, func(w http.ResponseWriter, _ *http.Request) {
			conn, buf, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Errorf("hijack: %v", err)
				return
			}
			defer conn.Close()
			content := strings.Join(d.hello, "\n") + "\n"
			fmt.Fprint(buf, "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n")
			fmt.Fprintf(buf, "%x\r\n%s\r\n", len(content), content)
			// Closing without the final empty chunk is a broken connection.
			_ = buf.Flush()
		})
		texts, last := read(t, client)
		require.Equal(t, "Hello, world!", strings.Join(texts, ""))
		require.Error(t, last.Err)
		require.NotErrorIs(t, last.Err, ai.ErrStreamIncomplete)
	})
}

func TestStreamSkipsWhatItCannotRead(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		noise := []string{": comment\n", "data: [DONE]\n", `data: {"half` + "\n", "{\"half\n", "\n"}
		texts, last := read(t, d.serve(t, noise, d.hello, noise, d.stop))
		require.Equal(t, "Hello, world!", strings.Join(texts, ""))
		require.True(t, last.Done)
	})
}

func TestStreamReadsLongLines(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		long := strings.Repeat("a", 200<<10)
		lines := make([]string, len(d.hello))
		for i, line := range d.hello {
			lines[i] = strings.ReplaceAll(line, "Hello, ", long)
		}
		texts, last := read(t, d.serve(t, lines, d.stop))
		require.Equal(t, long+"world!", strings.Join(texts, ""))
		require.True(t, last.Done)
	})
}

func TestStreamEndsQuietlyWhenTheReaderLeaves(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		left := make(chan struct{})
		client := d.handle(t, func(w http.ResponseWriter, r *http.Request) {
			for _, line := range d.hello {
				fmt.Fprintf(w, "%s\n", line)
			}
			w.(http.Flusher).Flush()
			<-r.Context().Done()
			close(left)
		})
		ctx, cancel := context.WithCancel(t.Context())
		chunks, err := client.StreamGenerate(ctx, ai.UserRequest("hi"))
		require.NoError(t, err)
		require.Equal(t, "Hello, ", (<-chunks).Text)
		cancel()
		for chunk := range chunks {
			require.False(t, chunk.Done || chunk.Err != nil, "unexpected terminal chunk %+v", chunk)
		}
		<-left // the provider notices as well and stops billing
	})
}

func TestRequestFailureKeepsTheMessageOutOfTheError(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		client := d.handle(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusNotFound)
			fmt.Fprint(w, d.errorBody)
		})
		_, err := client.StreamGenerate(t.Context(), ai.UserRequest("hi"))
		var failure *ai.APIError
		require.ErrorAs(t, err, &failure)
		require.Equal(t, http.StatusNotFound, failure.Status)
		require.Equal(t, "bad model", failure.Message)
		require.NotContains(t, err.Error(), "bad model", "errors are logged and the message can quote visitors")
	})
}

func TestRequestsDoNotFollowRedirectsWithTheKey(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		stranger := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
			t.Error("the request was redirected")
		}))
		t.Cleanup(stranger.Close)
		client := d.handle(t, func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, stranger.URL, http.StatusTemporaryRedirect)
		})
		_, err := client.StreamGenerate(t.Context(), ai.UserRequest("hi"))
		var failure *ai.APIError
		require.ErrorAs(t, err, &failure)
		require.Equal(t, http.StatusTemporaryRedirect, failure.Status)
	})
}

func TestRequestNeedsAQuestion(t *testing.T) {
	eachDialect(t, func(t *testing.T, d dialect) {
		client := d.handle(t, func(http.ResponseWriter, *http.Request) { t.Error("a request was sent") })
		for _, request := range []ai.Request{
			{},
			ai.UserRequest("  "),
			{Messages: []ai.Message{{Role: ai.RoleAssistant, Content: "Hello"}}},
		} {
			_, err := client.StreamGenerate(t.Context(), request)
			require.ErrorIs(t, err, ai.ErrEmptyRequest)
		}
	})
}

func TestRequestBodies(t *testing.T) {
	temperature := 0.3
	request := ai.Request{
		System: "Be brief.",
		Messages: []ai.Message{
			{Role: ai.RoleUser, Content: "One?"},
			{Role: ai.RoleAssistant, Content: "Two."},
			{Role: ai.RoleUser, Content: "Three?"},
		},
		MaxTokens: 900,
	}
	with := func(effort ai.Effort, temperature *float64) ai.Request {
		changed := request
		changed.Effort, changed.Temperature = effort, temperature
		return changed
	}
	const (
		geminiStart    = `{"systemInstruction":{"parts":[{"text":"Be brief."}]},"contents":[{"role":"user","parts":[{"text":"One?"}]},{"role":"model","parts":[{"text":"Two."}]},{"role":"user","parts":[{"text":"Three?"}]}],"store":false,"generationConfig":{"maxOutputTokens":900`
		turns          = `[{"role":"user","content":"One?"},{"role":"assistant","content":"Two."},{"role":"user","content":"Three?"}]`
		openAIStart    = `{"model":"some-model","instructions":"Be brief.","input":` + turns + `,"max_output_tokens":900,"stream":true,"store":false`
		anthropicStart = `{"model":"some-model","system":"Be brief.","messages":` + turns + `,"max_tokens":900,"stream":true`
		ollamaStart    = `{"model":"some-model","messages":[{"role":"system","content":"Be brief."},{"role":"user","content":"One?"},{"role":"assistant","content":"Two."},{"role":"user","content":"Three?"}],"stream":true,"truncate":false,"shift":false`
	)
	want := map[string]map[string]string{
		"defaults": {
			ai.ProviderGemini:    geminiStart + `}}`,
			ai.ProviderOpenAI:    openAIStart + `}`,
			ai.ProviderAnthropic: anthropicStart + `}`,
			ai.ProviderOllama:    ollamaStart + `,"options":{"num_ctx":8192,"num_predict":900}}`,
		},
		"reasoning": {
			ai.ProviderGemini: geminiStart + `,"temperature":0.3,"thinkingConfig":{"thinkingLevel":"LOW"}}}`,
			// Reasoning models reject the temperature, Anthropic's API always does.
			ai.ProviderOpenAI:    openAIStart + `,"reasoning":{"effort":"low"}}`,
			ai.ProviderAnthropic: anthropicStart + `,"output_config":{"effort":"low"}}`,
			ai.ProviderOllama:    ollamaStart + `,"think":"low","options":{"num_ctx":8192,"num_predict":900,"temperature":0.3}}`,
		},
		"no reasoning": {
			ai.ProviderGemini:    geminiStart + `,"temperature":0.3,"thinkingConfig":{"thinkingLevel":"MINIMAL"}}}`,
			ai.ProviderOpenAI:    openAIStart + `,"temperature":0.3,"reasoning":{"effort":"none"}}`,
			ai.ProviderAnthropic: anthropicStart + `,"output_config":{"effort":"low"}}`,
			ai.ProviderOllama:    ollamaStart + `,"think":false,"options":{"num_ctx":8192,"num_predict":900,"temperature":0.3}}`,
		},
	}
	requests := map[string]ai.Request{
		"defaults":     request,
		"reasoning":    with(ai.EffortLow, &temperature),
		"no reasoning": with(ai.EffortNone, &temperature),
	}
	eachDialect(t, func(t *testing.T, d dialect) {
		var body []byte
		client := d.handle(t, func(w http.ResponseWriter, r *http.Request) {
			require.Equal(t, http.MethodPost, r.Method)
			require.Equal(t, d.path, r.URL.RequestURI())
			require.Equal(t, d.key[1], r.Header.Get(d.key[0]))
			require.NotContains(t, r.URL.String(), "secret")
			body, _ = io.ReadAll(r.Body)
			for _, line := range d.stop {
				fmt.Fprintf(w, "%s\n", line)
			}
		})
		for name, r := range requests {
			_, err := client.Generate(t.Context(), r)
			require.ErrorIs(t, err, ai.ErrEmptyAnswer)
			require.JSONEq(t, want[name][d.name], string(body), name)
		}
	})
}

func TestAnthropicAsksForAFallbackModelOnlyWhereSupported(t *testing.T) {
	for model, supported := range map[string]bool{
		"claude-opus-5-6":   true,
		"claude-sonnet-5-6": true,
		"claude-haiku-5-5":  false,
		"claude-opus-4-8":   false,
	} {
		t.Run(model, func(t *testing.T) {
			var (
				beta string
				body struct {
					Fallbacks string `json:"fallbacks"`
				}
			)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				beta = r.Header.Get("anthropic-beta")
				require.Equal(t, "2026-10-21", r.Header.Get("anthropic-version"))
				_ = json.NewDecoder(r.Body).Decode(&body)
			}))
			t.Cleanup(server.Close)
			_, err := ai.NewAnthropic(ai.Options{Key: "secret", Model: model, BaseURL: server.URL}).Generate(t.Context(), ai.UserRequest("hi"))
			require.ErrorIs(t, err, ai.ErrStreamIncomplete)
			require.Equal(t, supported, beta != "")
			require.Equal(t, supported, body.Fallbacks == "default")
		})
	}
}

func TestGeminiReportsABlockedQuestion(t *testing.T) {
	client := dialects[0].serve(t, sse(`{"promptFeedback":{"blockReason":"PROHIBITED_CONTENT"},"usageMetadata":{"promptTokenCount":10,"totalTokenCount":10}}`))
	texts, last := read(t, client)
	require.Empty(t, texts)
	require.Equal(t, ai.FinishFiltered, last.FinishReason)
	require.Equal(t, 10, last.Usage.PromptTokens)
}

func TestCollectReportsACancelledStream(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	chunks := make(chan ai.StreamChunk)
	close(chunks)
	_, err := ai.Collect(ctx, chunks)
	require.True(t, errors.Is(err, context.Canceled))
}

func TestCheckCostsNothing(t *testing.T) {
	want := map[string]string{
		ai.ProviderGemini:    "GET /v1beta/models/some-model",
		ai.ProviderOpenAI:    "GET /models/some-model",
		ai.ProviderAnthropic: "GET /v1/models/some-model",
		ai.ProviderOllama:    `POST /api/show {"model":"some-model"}`,
	}
	for _, d := range dialects {
		t.Run(d.name, func(t *testing.T) {
			status := http.StatusOK
			var asked string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				body, _ := io.ReadAll(r.Body)
				asked = strings.TrimSpace(r.Method + " " + r.URL.Path + " " + string(body))
				require.Equal(t, d.key[1], r.Header.Get(d.key[0]))
				w.WriteHeader(status)
			}))
			defer server.Close()
			client := d.open(ai.Options{Key: "secret", Model: "some-model", BaseURL: server.URL})
			require.NoError(t, client.Check(t.Context()))
			require.Equal(t, want[d.name], asked)

			status = http.StatusUnauthorized
			var refused *ai.APIError
			require.ErrorAs(t, client.Check(t.Context()), &refused)
			require.Equal(t, http.StatusUnauthorized, refused.Status)
		})
	}
}
