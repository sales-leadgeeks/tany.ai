package ai

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

const (
	// maxStreamLineBytes caps a single line of a streamed answer.
	maxStreamLineBytes = 4 << 20
	maxErrorBodyBytes  = 64 << 10
	maxErrorRunes      = 300
)

// Names of the supported providers.
const (
	ProviderGemini    = "gemini"
	ProviderOpenAI    = "openai"
	ProviderAnthropic = "anthropic"
	ProviderOllama    = "ollama"
	ProviderLeapcell  = "leapcell"
	ProviderMock      = "mock"
)

// Options configures the connection to one provider.
type Options struct {
	Key     string
	Model   string
	BaseURL string
	// ContextTokens is the size of the context window to ask for. Only Ollama
	// uses it; elsewhere it is a fixed property of the model.
	ContextTokens int
	// HTTPClient replaces the default client in tests.
	HTTPClient *http.Client
}

// APIError is a request the provider answered with an error.
type APIError struct {
	Provider string
	Status   int
	// Message is the provider's own explanation. It can quote the request, so
	// show it to administrators but keep it out of the logs.
	Message string
}

func (e *APIError) Error() string {
	if e.Status == 0 {
		return e.Provider + " reported an error"
	}
	return fmt.Sprintf("%s request failed: status=%d", e.Provider, e.Status)
}

// wire is what differs between providers: how a request looks and how the lines
// of the streamed answer are read.
type wire interface {
	// request returns the path and the JSON body that start a streamed answer.
	request(r Request) (path string, body any)
	// check returns a request that costs nothing and fails when the key or the
	// model is not accepted.
	check() (method, path string, body any)
	// read interprets one JSON document of the stream and returns its text.
	read(data []byte, a *answer) (string, error)
}

// answer collects what a stream says about itself.
type answer struct {
	finish FinishReason
	usage  *Usage
	// ended is set when nothing more will follow.
	ended bool
}

// Client streams answers from one model of one provider.
type Client struct {
	source  Source
	baseURL string
	header  http.Header
	http    *http.Client
	wire    wire
}

func newClient(provider, defaultURL string, o Options, header http.Header, w wire) *Client {
	return &Client{
		source:  Source{Provider: provider, Model: o.Model},
		baseURL: baseURL(o.BaseURL, defaultURL),
		header:  header,
		http:    httpClient(o),
		wire:    w,
	}
}

func baseURL(configured, fallback string) string {
	if configured = strings.TrimSpace(configured); configured != "" {
		fallback = configured
	}
	return strings.TrimRight(fallback, "/")
}

// httpClient never follows redirects: Go would send API keys that are not in
// the Authorization header along to the new host. There is no overall timeout
// because answers are streamed; the caller's context ends the request.
func httpClient(o Options) *http.Client {
	client := http.Client{}
	if o.HTTPClient != nil {
		client = *o.HTTPClient
	}
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &client
}

// Check reports whether the provider accepts the key and knows the model.
func (c *Client) Check(ctx context.Context) error {
	method, path, body := c.wire.check()
	resp, err := call(ctx, c.http, c.source.Provider, method, c.baseURL+path, c.header, body)
	if err != nil {
		return err
	}
	return resp.Body.Close()
}

// Generate returns the complete answer.
func (c *Client) Generate(ctx context.Context, r Request) (Response, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	chunks, err := c.StreamGenerate(ctx, r)
	if err != nil {
		return Response{Source: c.source}, err
	}
	return Collect(ctx, chunks)
}

// StreamGenerate starts an answer and delivers it piece by piece.
func (c *Client) StreamGenerate(ctx context.Context, r Request) (<-chan StreamChunk, error) {
	if err := r.Validate(); err != nil {
		return nil, err
	}
	path, body := c.wire.request(r)
	resp, err := postJSON(ctx, c.http, c.source.Provider, c.baseURL+path, c.header, body)
	if err != nil {
		return nil, err
	}
	chunks := make(chan StreamChunk)
	go func() {
		defer resp.Body.Close()
		defer close(chunks)
		c.forward(ctx, resp.Body, chunks)
	}()
	return chunks, nil
}

// forward sends the text of a stream and then exactly one terminal chunk,
// unless ctx ends first.
func (c *Client) forward(ctx context.Context, body io.Reader, chunks chan<- StreamChunk) {
	send := func(chunk StreamChunk) bool {
		select {
		case <-ctx.Done():
			return false
		case chunks <- chunk:
			return true
		}
	}

	lines := bufio.NewScanner(body)
	lines.Buffer(make([]byte, 0, 64<<10), maxStreamLineBytes)
	var (
		a   answer
		err error
	)
	for !a.ended && err == nil && lines.Scan() {
		data, ok := payload(lines.Bytes())
		if !ok {
			continue
		}
		var text string
		if text, err = c.wire.read(data, &a); errors.Is(err, errMalformed) {
			// One unreadable event is not worth losing the answer.
			err = nil
			continue
		}
		if text != "" && !send(StreamChunk{Text: text}) {
			return
		}
	}
	// A cancelled request gets no terminal chunk, so no send races ctx.Done().
	if ctx.Err() != nil {
		return
	}
	switch {
	case err != nil:
	case a.finish != "":
		send(StreamChunk{Done: true, FinishReason: a.finish, Usage: a.usage, Source: c.source})
		return
	case lines.Err() != nil:
		err = fmt.Errorf("reading %s stream: %w", c.source.Provider, lines.Err())
	default:
		err = ErrStreamIncomplete
	}
	send(StreamChunk{Err: err, Usage: a.usage, Source: c.source})
}

// payload extracts the JSON of a line. Server-Sent Events put it after "data:",
// newline-delimited JSON has nothing else on the line.
func payload(line []byte) ([]byte, bool) {
	if data, found := bytes.CutPrefix(line, []byte("data:")); found {
		line = data
	}
	line = bytes.TrimSpace(line)
	return line, len(line) > 0 && line[0] == '{'
}

var errMalformed = errors.New("malformed event")

func decode(data []byte, event any) error {
	if err := json.Unmarshal(data, event); err != nil {
		return fmt.Errorf("%w: %w", errMalformed, err)
	}
	return nil
}

// postJSON sends a document and returns the response when it succeeded.
func postJSON(ctx context.Context, client *http.Client, provider, url string, header http.Header, body any) (*http.Response, error) {
	return call(ctx, client, provider, http.MethodPost, url, header, body)
}

func call(ctx context.Context, client *http.Client, provider, method, url string, header http.Header, body any) (*http.Response, error) {
	var content io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("encode %s request: %w", provider, err)
		}
		content = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, content)
	if err != nil {
		return nil, fmt.Errorf("create %s request: %w", provider, err)
	}
	for name, values := range header {
		req.Header[name] = values
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%s request: %w", provider, err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		defer resp.Body.Close()
		content, _ := io.ReadAll(io.LimitReader(resp.Body, maxErrorBodyBytes))
		return nil, &APIError{Provider: provider, Status: resp.StatusCode, Message: errorMessage(content)}
	}
	return resp, nil
}

// errorMessage finds the explanation in an error document. It is either
// {"error": "text"} or {"error": {"message": "text"}}.
func errorMessage(content []byte) string {
	var document struct {
		Error json.RawMessage `json:"error"`
	}
	_ = json.Unmarshal(content, &document)
	var text string
	if json.Unmarshal(document.Error, &text) != nil {
		var detail struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(document.Error, &detail)
		text = detail.Message
	}
	return shorten(text)
}

func shorten(text string) string {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) > maxErrorRunes {
		return string(runes[:maxErrorRunes]) + "…"
	}
	return string(runes)
}
