// Package ai talks to the services that write answers and compute embeddings.
// Every provider is reached through the same types and ends its stream the same
// way, so the rest of the application does not know which one is in use.
package ai

import (
	"context"
	"errors"
	"strings"
)

// Usage counts the tokens of one call. Every provider reports these numbers
// differently; the adapters convert them to this meaning.
type Usage struct {
	// PromptTokens is the whole input, including CachedTokens.
	PromptTokens int
	// CachedTokens is the part of the input the provider had cached.
	CachedTokens int
	// CompletionTokens is the visible answer.
	CompletionTokens int
	// ThoughtTokens counts reasoning tokens billed but not shown.
	ThoughtTokens int
	TotalTokens   int
}

// FinishReason says why a provider stopped writing.
type FinishReason string

const (
	// FinishStop is a complete answer.
	FinishStop FinishReason = "stop"
	// FinishLength is an answer cut off at the token limit.
	FinishLength FinishReason = "length"
	// FinishFiltered is an answer the provider refused or cut off for safety.
	FinishFiltered FinishReason = "filtered"
	// FinishOther is any reason that has no equivalent above.
	FinishOther FinishReason = "other"
)

// Source identifies the model that produced an answer.
type Source struct {
	Provider string
	Model    string
}

// StreamChunk represents a single piece of a streaming response.
//
// A stream ends with exactly one terminal chunk: either Done is true (the
// provider reported a finish reason) or Err is set (the stream broke or ended
// without a finish reason). A closed channel without a terminal chunk means
// the request context was cancelled.
type StreamChunk struct {
	Text         string
	Done         bool
	Usage        *Usage       // populated on the terminal chunk when known
	FinishReason FinishReason // set on the Done chunk
	Err          error        // set when the stream failed or ended incomplete
	Source       Source       // set on the terminal chunk
}

// Role identifies the author of a conversation message.
type Role string

const (
	RoleUser      Role = "user"
	RoleAssistant Role = "assistant"
)

// Message is one turn of a conversation.
type Message struct {
	Role    Role
	Content string
}

// Effort is how much a model may reason before it answers. Models that cannot
// reason reject every value except EffortDefault.
type Effort string

const (
	// EffortDefault leaves the choice to the model and works with all of them.
	EffortDefault Effort = ""
	EffortNone    Effort = "none"
	EffortLow     Effort = "low"
	EffortMedium  Effort = "medium"
	EffortHigh    Effort = "high"
)

// defaultMaxTokens is used when a request does not set a limit. Reasoning counts
// against it, so it is well above the length of a normal answer.
const defaultMaxTokens = 8192

// Request captures a text generation request sent to an AI provider.
type Request struct {
	// System holds instructions and grounding data. It is kept apart from the
	// messages so visitor text can never be mistaken for instructions.
	System string
	// Messages alternate between user and assistant, oldest first, and end with
	// the user's question.
	Messages []Message
	// MaxTokens limits the output, reasoning included.
	MaxTokens int
	// Temperature is nil for the model's own default. Many current models accept
	// nothing else, so adapters leave it out where it would be rejected.
	Temperature *float64
	Effort      Effort
}

// UserRequest builds a request with a single user message.
func UserRequest(text string) Request {
	return Request{Messages: []Message{{Role: RoleUser, Content: text}}}
}

var (
	// ErrStreamIncomplete is reported when a stream ends without a finish reason.
	ErrStreamIncomplete = errors.New("stream ended without a finish reason")
	// ErrEmptyRequest is returned when a request has no user text to answer.
	ErrEmptyRequest = errors.New("a request needs a user message")
	// ErrEmptyAnswer is reported when a provider finished without any text.
	ErrEmptyAnswer = errors.New("provider returned an empty answer")
	// ErrFiltered is reported when a provider refused to answer.
	ErrFiltered = errors.New("provider refused to answer")
)

// Validate checks the parts of the contract every provider relies on.
func (r Request) Validate() error {
	if len(r.Messages) == 0 {
		return ErrEmptyRequest
	}
	last := r.Messages[len(r.Messages)-1]
	if last.Role != RoleUser || strings.TrimSpace(last.Content) == "" {
		return ErrEmptyRequest
	}
	return nil
}

func (r Request) maxTokens() int {
	if r.MaxTokens <= 0 {
		return defaultMaxTokens
	}
	return r.MaxTokens
}

// Response represents a normalized AI generation result.
type Response struct {
	Text         string
	Usage        Usage
	FinishReason FinishReason
	Source       Source
}

// Provider describes the capabilities required from any AI text generator.
type Provider interface {
	Generate(ctx context.Context, r Request) (Response, error)
}

// StreamProvider is a provider that delivers the answer while it is written.
type StreamProvider interface {
	Provider
	StreamGenerate(ctx context.Context, r Request) (<-chan StreamChunk, error)
}

// Collect reads a whole stream. Generate is built on it, so a complete answer
// and a streamed one can never differ. On failure the response still holds what
// arrived, including the usage.
func Collect(ctx context.Context, chunks <-chan StreamChunk) (Response, error) {
	var (
		text strings.Builder
		resp Response
	)
	for chunk := range chunks {
		text.WriteString(chunk.Text)
		if !chunk.Done && chunk.Err == nil {
			continue
		}
		resp.Text = strings.TrimSpace(text.String())
		resp.FinishReason = chunk.FinishReason
		resp.Source = chunk.Source
		if chunk.Usage != nil {
			resp.Usage = *chunk.Usage
		}
		switch {
		case chunk.Err != nil:
			return resp, chunk.Err
		case chunk.FinishReason == FinishFiltered:
			return resp, ErrFiltered
		case resp.Text == "":
			return resp, ErrEmptyAnswer
		}
		return resp, nil
	}
	if err := ctx.Err(); err != nil {
		return resp, err
	}
	return resp, ErrStreamIncomplete
}
