package ai

import (
	"net/http"
	"net/url"
	"strings"
)

const (
	defaultAnthropicURL = "https://api.anthropic.com"
	anthropicVersion    = "2026-10-21"
	// anthropicFallbackBeta lets the API answer with another Claude model when a
	// safety classifier declines the question.
	anthropicFallbackBeta = "server-side-fallback-2026-07-01"
)

// NewAnthropic answers with Anthropic's Messages API.
func NewAnthropic(o Options) *Client {
	header := http.Header{}
	header.Set("x-api-key", o.Key)
	header.Set("anthropic-version", anthropicVersion)
	w := anthropicWire{model: o.Model, fallbacks: acceptsFallbacks(o.Model)}
	if w.fallbacks {
		header.Set("anthropic-beta", anthropicFallbackBeta)
	}
	return newClient(ProviderAnthropic, defaultAnthropicURL, o, header, w)
}

// acceptsFallbacks reports whether a model is known to accept the fallbacks
// parameter. Others would reject the whole request, so when in doubt it is left
// out and a refusal goes to the next provider instead.
func acceptsFallbacks(model string) bool {
	for _, family := range []string{"claude-opus-5", "claude-fable-5", "claude-sonnet-5-"} {
		if strings.HasPrefix(model, family) {
			return true
		}
	}
	return false
}

type anthropicWire struct {
	model     string
	fallbacks bool
}

type anthropicMessage struct {
	Role    Role   `json:"role"`
	Content string `json:"content"`
}

// anthropicRequest has no temperature: this version of the API rejects it.
type anthropicRequest struct {
	Model        string             `json:"model"`
	MaxTokens    int                `json:"max_tokens"`
	System       string             `json:"system,omitempty"`
	Messages     []anthropicMessage `json:"messages"`
	OutputConfig *anthropicOutput   `json:"output_config,omitempty"`
	Fallbacks    string             `json:"fallbacks,omitempty"`
	Stream       bool               `json:"stream"`
}

type anthropicOutput struct {
	Effort Effort `json:"effort"`
}

func (w anthropicWire) request(r Request) (string, any) {
	body := anthropicRequest{
		Model:     w.model,
		MaxTokens: r.maxTokens(),
		System:    r.System,
		Messages:  make([]anthropicMessage, 0, len(r.Messages)),
		Stream:    true,
	}
	switch r.Effort {
	case EffortDefault:
	case EffortNone:
		// Current models always reason; low is the least they do.
		body.OutputConfig = &anthropicOutput{Effort: EffortLow}
	default:
		body.OutputConfig = &anthropicOutput{Effort: r.Effort}
	}
	if w.fallbacks {
		body.Fallbacks = "default"
	}
	for _, message := range r.Messages {
		body.Messages = append(body.Messages, anthropicMessage(message))
	}
	return "/v1/messages", body
}

type anthropicUsage struct {
	InputTokens              int `json:"input_tokens"`
	CacheReadInputTokens     int `json:"cache_read_input_tokens"`
	CacheCreationInputTokens int `json:"cache_creation_input_tokens"`
	OutputTokens             int `json:"output_tokens"`
	OutputTokensDetails      struct {
		ThinkingTokens int `json:"thinking_tokens"`
	} `json:"output_tokens_details"`
}

type anthropicEvent struct {
	Type    string `json:"type"`
	Message struct {
		Usage *anthropicUsage `json:"usage"`
	} `json:"message"`
	Delta struct {
		Type       string `json:"type"`
		Text       string `json:"text"`
		StopReason string `json:"stop_reason"`
	} `json:"delta"`
	Usage *anthropicUsage `json:"usage"`
	Error struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (w anthropicWire) check() (string, string, any) {
	return http.MethodGet, "/v1/models/" + url.PathEscape(w.model), nil
}

func (w anthropicWire) read(data []byte, a *answer) (string, error) {
	var event anthropicEvent
	if err := decode(data, &event); err != nil {
		return "", err
	}
	switch event.Type {
	case "message_start":
		a.addAnthropic(event.Message.Usage)
	case "content_block_delta":
		if event.Delta.Type == "text_delta" {
			return event.Delta.Text, nil
		}
	case "message_delta":
		a.addAnthropic(event.Usage)
		switch event.Delta.StopReason {
		case "":
		case "end_turn", "stop_sequence":
			a.finish = FinishStop
		case "max_tokens", "model_context_window_exceeded":
			a.finish = FinishLength
		case "refusal":
			a.finish = FinishFiltered
		default:
			a.finish = FinishOther
		}
	case "message_stop":
		a.ended = true
	case "error":
		return "", &APIError{Provider: ProviderAnthropic, Message: shorten(event.Error.Message)}
	}
	return "", nil
}

// addAnthropic takes over newer counts. They are totals, not differences, but
// the last event may leave out the input.
func (a *answer) addAnthropic(u *anthropicUsage) {
	if u == nil {
		return
	}
	if a.usage == nil {
		a.usage = &Usage{}
	}
	// input_tokens leaves out everything that went through the cache.
	if input := u.InputTokens + u.CacheReadInputTokens + u.CacheCreationInputTokens; input > 0 {
		a.usage.PromptTokens, a.usage.CachedTokens = input, u.CacheReadInputTokens
	}
	thinking := u.OutputTokensDetails.ThinkingTokens
	a.usage.CompletionTokens, a.usage.ThoughtTokens = u.OutputTokens-thinking, thinking
	a.usage.TotalTokens = a.usage.PromptTokens + u.OutputTokens
}
