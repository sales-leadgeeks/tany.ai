package ai

import "net/http"

const (
	defaultOllamaURL = "http://localhost:11434"
	// defaultOllamaContext is larger than Ollama's own default on small machines
	// (4096), which does not hold the knowledge base and an answer.
	defaultOllamaContext = 8192
)

// NewOllama answers with models served by Ollama. A key is only needed when a
// proxy in front of it asks for one.
func NewOllama(o Options) *Client {
	if o.ContextTokens <= 0 {
		o.ContextTokens = defaultOllamaContext
	}
	return newClient(ProviderOllama, defaultOllamaURL, o, ollamaHeader(o.Key),
		ollamaWire{model: o.Model, contextTokens: o.ContextTokens})
}

func ollamaHeader(key string) http.Header {
	if key == "" {
		return http.Header{}
	}
	return bearerHeader(key)
}

type ollamaWire struct {
	model         string
	contextTokens int
}

type ollamaMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type ollamaRequest struct {
	Model    string          `json:"model"`
	Messages []ollamaMessage `json:"messages"`
	Stream   bool            `json:"stream"`
	Options  ollamaOptions   `json:"options"`
	// Think is a boolean or a level, and left out for the model's default.
	Think any `json:"think,omitempty"`
	// Truncate and Shift are off: Ollama would silently drop the oldest text,
	// which can be the instructions. An error lets another provider answer.
	Truncate bool `json:"truncate"`
	Shift    bool `json:"shift"`
}

type ollamaOptions struct {
	ContextTokens int      `json:"num_ctx"`
	MaxTokens     int      `json:"num_predict"`
	Temperature   *float64 `json:"temperature,omitempty"`
}

func (w ollamaWire) request(r Request) (string, any) {
	body := ollamaRequest{
		Model:    w.model,
		Messages: make([]ollamaMessage, 0, len(r.Messages)+1),
		Stream:   true,
		Options: ollamaOptions{
			ContextTokens: w.contextTokens,
			MaxTokens:     r.maxTokens(),
			Temperature:   r.Temperature,
		},
	}
	switch r.Effort {
	case EffortDefault:
	case EffortNone:
		body.Think = false
	default:
		body.Think = r.Effort
	}
	if r.System != "" {
		body.Messages = append(body.Messages, ollamaMessage{Role: "system", Content: r.System})
	}
	for _, message := range r.Messages {
		body.Messages = append(body.Messages, ollamaMessage{Role: string(message.Role), Content: message.Content})
	}
	return "/api/chat", body
}

type ollamaEvent struct {
	Message struct {
		Content string `json:"content"`
	} `json:"message"`
	Done            bool   `json:"done"`
	DoneReason      string `json:"done_reason"`
	PromptEvalCount int    `json:"prompt_eval_count"`
	EvalCount       int    `json:"eval_count"`
	Error           string `json:"error"`
}

func (w ollamaWire) check() (string, string, any) {
	return http.MethodPost, "/api/show", map[string]string{"model": w.model}
}

func (w ollamaWire) read(data []byte, a *answer) (string, error) {
	var event ollamaEvent
	if err := decode(data, &event); err != nil {
		return "", err
	}
	if event.Error != "" {
		return "", &APIError{Provider: ProviderOllama, Message: shorten(event.Error)}
	}
	if event.Done {
		a.ended = true
		// The counts do not say how much of the output was reasoning.
		a.usage = &Usage{
			PromptTokens:     event.PromptEvalCount,
			CompletionTokens: event.EvalCount,
			TotalTokens:      event.PromptEvalCount + event.EvalCount,
		}
		switch event.DoneReason {
		case "stop", "":
			a.finish = FinishStop
		case "length":
			a.finish = FinishLength
		default:
			a.finish = FinishOther
		}
	}
	return event.Message.Content, nil
}
