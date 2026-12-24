package ai

import (
	"context"
	"errors"
	"strings"
)

// Usage captures token consumption for a generation call.
type Usage struct {
	PromptTokens     int
	CompletionTokens int
	// ThoughtTokens counts reasoning tokens billed but not shown.
	ThoughtTokens int
	TotalTokens   int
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
	Usage        *Usage // populated on the terminal chunk when known
	FinishReason string // provider finish reason, set on the Done chunk
	Err          error  // set when the stream failed or ended incomplete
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

// Request captures a text generation request sent to an AI provider.
type Request struct {
	// System holds instructions and grounding data. It is kept apart from the
	// messages so visitor text can never be mistaken for instructions.
	System string
	// Messages alternate between user and assistant, oldest first, and end with
	// the user's question.
	Messages    []Message
	MaxTokens   int
	Temperature float32
}

// UserRequest builds a request with a single user message.
func UserRequest(text string) Request {
	return Request{Messages: []Message{{Role: RoleUser, Content: text}}}
}

// ErrStreamIncomplete is reported when a stream ends without a finish reason.
var ErrStreamIncomplete = errors.New("stream ended without a finish reason")

// ErrEmptyRequest is returned when a request has no user text to answer.
var ErrEmptyRequest = errors.New("a request needs a user message")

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

// Response represents a normalized AI generation result.
type Response struct {
	Text         string
	Usage        Usage
	FinishReason string
}

// Provider describes the capabilities required from any AI text generator.
type Provider interface {
	Generate(ctx context.Context, r Request) (Response, error)
}

// StreamProvider is optionally implemented by providers that support streaming.
type StreamProvider interface {
	Provider
	StreamGenerate(ctx context.Context, r Request) (<-chan StreamChunk, error)
}
