package ai

import (
	"net/http"
	"net/url"
)

const defaultOpenAIURL = "https://api.openai.com/v1"

// NewOpenAI answers with OpenAI's Responses API.
func NewOpenAI(o Options) *Client {
	return newClient(ProviderOpenAI, defaultOpenAIURL, o, bearerHeader(o.Key), openAIWire{model: o.Model})
}

func bearerHeader(key string) http.Header {
	header := http.Header{}
	header.Set("Authorization", "Bearer "+key)
	return header
}

type openAIWire struct{ model string }

type openAIMessage struct {
	Role    Role   `json:"role"`
	Content string `json:"content"`
}

type openAIRequest struct {
	Model           string           `json:"model"`
	Instructions    string           `json:"instructions,omitempty"`
	Input           []openAIMessage  `json:"input"`
	MaxOutputTokens int              `json:"max_output_tokens"`
	Temperature     *float64         `json:"temperature,omitempty"`
	Reasoning       *openAIReasoning `json:"reasoning,omitempty"`
	Stream          bool             `json:"stream"`
	// Store is false so that OpenAI does not keep conversations for later
	// retrieval. The API stores them unless told otherwise.
	Store bool `json:"store"`
}

type openAIReasoning struct {
	Effort Effort `json:"effort"`
}

func (w openAIWire) request(r Request) (string, any) {
	body := openAIRequest{
		Model:           w.model,
		Instructions:    r.System,
		Input:           make([]openAIMessage, 0, len(r.Messages)),
		MaxOutputTokens: r.maxTokens(),
		Stream:          true,
	}
	if r.Effort != EffortDefault {
		body.Reasoning = &openAIReasoning{Effort: r.Effort}
	}
	// Models that reason reject the temperature.
	if r.Effort == EffortNone {
		body.Temperature = r.Temperature
	}
	for _, message := range r.Messages {
		body.Input = append(body.Input, openAIMessage(message))
	}
	return "/responses", body
}

type openAIEvent struct {
	Type     string `json:"type"`
	Delta    string `json:"delta"`
	Message  string `json:"message"`
	Response struct {
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
		IncompleteDetails *struct {
			Reason string `json:"reason"`
		} `json:"incomplete_details"`
		Usage *struct {
			InputTokens        int `json:"input_tokens"`
			InputTokensDetails struct {
				CachedTokens int `json:"cached_tokens"`
			} `json:"input_tokens_details"`
			OutputTokens        int `json:"output_tokens"`
			OutputTokensDetails struct {
				ReasoningTokens int `json:"reasoning_tokens"`
			} `json:"output_tokens_details"`
			TotalTokens int `json:"total_tokens"`
		} `json:"usage"`
	} `json:"response"`
}

func (w openAIWire) check() (string, string, any) {
	return http.MethodGet, "/models/" + url.PathEscape(w.model), nil
}

func (w openAIWire) read(data []byte, a *answer) (string, error) {
	// Most event types are irrelevant here, and some use the same field names for
	// other things, so look at the type before reading the rest.
	var kind struct {
		Type string `json:"type"`
	}
	if err := decode(data, &kind); err != nil {
		return "", err
	}
	switch kind.Type {
	case "response.output_text.delta", "response.refusal.delta",
		"response.completed", "response.incomplete", "response.failed", "error":
	default:
		return "", nil
	}

	var event openAIEvent
	if err := decode(data, &event); err != nil {
		return "", err
	}
	if u := event.Response.Usage; u != nil {
		a.usage = &Usage{
			PromptTokens:     u.InputTokens,
			CachedTokens:     u.InputTokensDetails.CachedTokens,
			CompletionTokens: u.OutputTokens - u.OutputTokensDetails.ReasoningTokens,
			ThoughtTokens:    u.OutputTokensDetails.ReasoningTokens,
			TotalTokens:      u.TotalTokens,
		}
	}
	switch event.Type {
	case "response.output_text.delta", "response.refusal.delta":
		// A refusal is written for the reader, e.g. "I can't help with that".
		return event.Delta, nil
	case "response.completed":
		a.finish, a.ended = FinishStop, true
	case "response.incomplete":
		a.finish, a.ended = FinishOther, true
		if details := event.Response.IncompleteDetails; details != nil {
			switch details.Reason {
			case "max_output_tokens":
				a.finish = FinishLength
			case "content_filter":
				a.finish = FinishFiltered
			}
		}
	case "response.failed", "error":
		message := event.Message
		if event.Response.Error != nil {
			message = event.Response.Error.Message
		}
		return "", &APIError{Provider: ProviderOpenAI, Message: shorten(message)}
	}
	return "", nil
}
