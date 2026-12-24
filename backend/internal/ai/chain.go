package ai

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

var (
	// ErrNoProvider is reported when no provider is configured.
	ErrNoProvider = errors.New("no AI provider is configured")
	// ErrTooSlow is reported when a provider did not start to answer in time.
	ErrTooSlow = errors.New("provider did not start to answer in time")
)

// Candidate is a model that can answer.
type Candidate struct {
	Source   Source
	Provider StreamProvider
	// ContextTokens is the size of the model's context window.
	ContextTokens int
}

// Attempt describes one finished call to a provider.
type Attempt struct {
	Source       Source
	Usage        Usage
	FinishReason FinishReason
	Duration     time.Duration
	Err          error
}

// Chain asks its candidates in order until one answers. Once text has reached
// the reader it stays with that candidate: a second answer cannot continue the
// first one's sentence.
type Chain struct {
	Candidates []Candidate
	// FirstTextTimeout is how long a candidate may stay silent while there is
	// another one to ask. The last one has as long as the context allows.
	FirstTextTimeout time.Duration
	// Observe is called after every attempt.
	Observe func(ctx context.Context, attempt Attempt)
}

// Generate implements Provider.
func (c *Chain) Generate(ctx context.Context, r Request) (Response, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	chunks, err := c.StreamGenerate(ctx, r)
	if err != nil {
		return Response{}, err
	}
	return Collect(ctx, chunks)
}

// StreamGenerate implements StreamProvider. The terminal chunk names the
// candidate that answered. Provider failures arrive in it, not as an error here.
func (c *Chain) StreamGenerate(ctx context.Context, r Request) (<-chan StreamChunk, error) {
	if len(c.Candidates) == 0 {
		return nil, ErrNoProvider
	}
	if err := r.Validate(); err != nil {
		return nil, err
	}
	chunks := make(chan StreamChunk)
	go func() {
		defer close(chunks)
		c.run(ctx, r, func(chunk StreamChunk) bool {
			select {
			case <-ctx.Done():
				return false
			case chunks <- chunk:
				return true
			}
		})
	}()
	return chunks, nil
}

func (c *Chain) run(ctx context.Context, r Request, send func(StreamChunk) bool) {
	var failures []error
	for i, candidate := range c.Candidates {
		timeout := c.FirstTextTimeout
		if i == len(c.Candidates)-1 {
			timeout = 0
		}
		attempt, started := try(ctx, candidate, r, timeout, send)
		if c.Observe != nil {
			c.Observe(ctx, attempt)
		}
		usage := attempt.Usage
		switch {
		case ctx.Err() != nil:
			return
		case attempt.Err == nil:
			send(StreamChunk{Done: true, FinishReason: attempt.FinishReason, Usage: &usage, Source: attempt.Source})
			return
		case started:
			send(StreamChunk{Err: attempt.Err, Usage: &usage, Source: attempt.Source})
			return
		}
		failures = append(failures, fmt.Errorf("%s: %w", candidate.Source.Provider, attempt.Err))
	}
	send(StreamChunk{Err: errors.Join(failures...), Source: c.Candidates[0].Source})
}

// try asks one candidate and passes its text on. It reports whether any text was
// passed on.
func try(ctx context.Context, candidate Candidate, r Request, timeout time.Duration, send func(StreamChunk) bool) (attempt Attempt, started bool) {
	attempt.Source = candidate.Source
	begin := time.Now()
	defer func() { attempt.Duration = time.Since(begin) }()

	if r, attempt.Err = Fit(r, candidate.ContextTokens); attempt.Err != nil {
		return attempt, false
	}
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	inTime := func() bool { return true }
	if timeout > 0 {
		inTime = time.AfterFunc(timeout, func() { cancel(ErrTooSlow) }).Stop
		defer inTime()
	}

	chunks, err := candidate.Provider.StreamGenerate(ctx, r)
	if err != nil {
		attempt.Err = causeOr(ctx, err)
		return attempt, false
	}
	// Models like to begin with a line break. It is no answer yet, so it does not
	// rule out asking the next candidate.
	blank := ""
	for chunk := range chunks {
		text := blank + chunk.Text
		blank = ""
		switch {
		case text == "":
		case !started && strings.TrimSpace(text) == "":
			blank = text
		case !started && !inTime():
			// The time was up just before this text arrived.
			attempt.Err = ErrTooSlow
			return attempt, false
		default:
			started = true
			if !send(StreamChunk{Text: text}) {
				attempt.Err = causeOr(ctx, context.Canceled)
				return attempt, started
			}
		}
		if !chunk.Done && chunk.Err == nil {
			continue
		}
		if chunk.Usage != nil {
			attempt.Usage = *chunk.Usage
		}
		attempt.FinishReason = chunk.FinishReason
		switch {
		case chunk.Err != nil:
			attempt.Err = chunk.Err
		case chunk.FinishReason == FinishFiltered:
			attempt.Err = ErrFiltered
		case !started:
			attempt.Err = ErrEmptyAnswer
		}
		return attempt, started
	}
	attempt.Err = causeOr(ctx, ErrStreamIncomplete)
	return attempt, started
}

// causeOr explains a call that was cut off by its context.
func causeOr(ctx context.Context, err error) error {
	if cause := context.Cause(ctx); cause != nil {
		return cause
	}
	return err
}
