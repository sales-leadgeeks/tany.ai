package ai

import (
	"errors"
	"unicode"
)

// ErrTooLong is reported when a request does not fit into a model's context
// window even without the earlier conversation.
var ErrTooLong = errors.New("request does not fit into the context window")

// messageOverhead covers the markers a model puts around each message.
const messageOverhead = 8

// EstimateTokens guesses how many tokens a text has. Every provider counts
// differently, so it errs on the high side: Indonesian and English need about
// four letters per token, other scripts often one token per character.
func EstimateTokens(text string) int {
	ascii, other := 0, 0
	for _, r := range text {
		if r <= unicode.MaxASCII {
			ascii++
		} else {
			other++
		}
	}
	return (ascii+2)/3 + other
}

// OutputReserve is the part of a context window kept free for the answer.
func OutputReserve(contextTokens, maxTokens int) int {
	return min(maxTokens, contextTokens/4)
}

// Fit makes a request fit into a context window: the answer keeps its share and
// the oldest turns are dropped until the rest fits. The instructions and the
// question are never cut, because an answer without them would be wrong.
func Fit(r Request, contextTokens int) (Request, error) {
	if contextTokens <= 0 {
		return r, nil
	}
	r.MaxTokens = OutputReserve(contextTokens, r.maxTokens())
	budget := contextTokens - r.MaxTokens - EstimateTokens(r.System) - messageOverhead
	for _, message := range r.Messages {
		budget -= messageTokens(message)
	}
	// Turns are a question and its answer, so drop them in pairs.
	for budget < 0 && len(r.Messages) > 2 {
		budget += messageTokens(r.Messages[0]) + messageTokens(r.Messages[1])
		r.Messages = r.Messages[2:]
	}
	if budget < 0 {
		return r, ErrTooLong
	}
	return r, nil
}

func messageTokens(message Message) int {
	return EstimateTokens(message.Content) + messageOverhead
}
