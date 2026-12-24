package ai

import (
	"net/http"
	"net/url"
	"strings"
)

const defaultGeminiURL = "https://generativelanguage.googleapis.com"

// NewGemini answers with Google's Gemini API.
func NewGemini(o Options) *Client {
	return newClient(ProviderGemini, defaultGeminiURL, o, geminiHeader(o.Key), geminiWire{model: o.Model})
}

func geminiHeader(key string) http.Header {
	header := http.Header{}
	header.Set("x-goog-api-key", key)
	return header
}

type geminiWire struct{ model string }

type geminiPart struct {
	Text    string `json:"text"`
	Thought bool   `json:"thought,omitempty"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiRequest struct {
	SystemInstruction *geminiContent  `json:"systemInstruction,omitempty"`
	Contents          []geminiContent `json:"contents"`
	GenerationConfig  geminiConfig    `json:"generationConfig"`
	// Store keeps conversations out of the request log of the Google project.
	Store bool `json:"store"`
}

type geminiConfig struct {
	MaxOutputTokens int             `json:"maxOutputTokens"`
	Temperature     *float64        `json:"temperature,omitempty"`
	ThinkingConfig  *geminiThinking `json:"thinkingConfig,omitempty"`
}

type geminiThinking struct {
	ThinkingLevel string `json:"thinkingLevel"`
}

// geminiThinkingLevels has no way to switch reasoning off; minimal is closest.
var geminiThinkingLevels = map[Effort]string{
	EffortNone:   "MINIMAL",
	EffortLow:    "LOW",
	EffortMedium: "MEDIUM",
	EffortHigh:   "HIGH",
}

func (w geminiWire) request(r Request) (string, any) {
	body := geminiRequest{
		Contents: make([]geminiContent, 0, len(r.Messages)),
		GenerationConfig: geminiConfig{
			MaxOutputTokens: r.maxTokens(),
			Temperature:     r.Temperature,
		},
	}
	if level, ok := geminiThinkingLevels[r.Effort]; ok {
		body.GenerationConfig.ThinkingConfig = &geminiThinking{ThinkingLevel: level}
	}
	if r.System != "" {
		body.SystemInstruction = &geminiContent{Parts: []geminiPart{{Text: r.System}}}
	}
	for _, message := range r.Messages {
		role := "user"
		if message.Role == RoleAssistant {
			role = "model"
		}
		body.Contents = append(body.Contents, geminiContent{Role: role, Parts: []geminiPart{{Text: message.Content}}})
	}
	return "/v1beta/models/" + url.PathEscape(w.model) + ":streamGenerateContent?alt=sse", body
}

type geminiEvent struct {
	Candidates []struct {
		Content      geminiContent `json:"content"`
		FinishReason string        `json:"finishReason"`
	} `json:"candidates"`
	UsageMetadata *struct {
		PromptTokenCount        int `json:"promptTokenCount"`
		CachedContentTokenCount int `json:"cachedContentTokenCount"`
		CandidatesTokenCount    int `json:"candidatesTokenCount"`
		ThoughtsTokenCount      int `json:"thoughtsTokenCount"`
		TotalTokenCount         int `json:"totalTokenCount"`
	} `json:"usageMetadata"`
	PromptFeedback *struct {
		BlockReason string `json:"blockReason"`
	} `json:"promptFeedback"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

// read does not stop at the finish reason: the final token counts can follow it.
func (w geminiWire) check() (string, string, any) {
	return http.MethodGet, "/v1beta/models/" + url.PathEscape(w.model), nil
}

func (w geminiWire) read(data []byte, a *answer) (string, error) {
	var event geminiEvent
	if err := decode(data, &event); err != nil {
		return "", err
	}
	if event.Error != nil {
		return "", &APIError{Provider: ProviderGemini, Message: shorten(event.Error.Message)}
	}
	if u := event.UsageMetadata; u != nil {
		a.usage = &Usage{
			PromptTokens:     u.PromptTokenCount,
			CachedTokens:     u.CachedContentTokenCount,
			CompletionTokens: u.CandidatesTokenCount,
			ThoughtTokens:    u.ThoughtsTokenCount,
			TotalTokens:      u.TotalTokenCount,
		}
	}
	if len(event.Candidates) == 0 {
		// A refused question has no candidates at all, only the reason.
		if event.PromptFeedback != nil && event.PromptFeedback.BlockReason != "" {
			a.finish = FinishFiltered
		}
		return "", nil
	}
	candidate := event.Candidates[0]
	switch candidate.FinishReason {
	case "", "FINISH_REASON_UNSPECIFIED":
	case "STOP":
		a.finish = FinishStop
	case "MAX_TOKENS":
		a.finish = FinishLength
	case "SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII":
		a.finish = FinishFiltered
	default:
		a.finish = FinishOther
	}
	var text strings.Builder
	for _, part := range candidate.Content.Parts {
		if !part.Thought {
			text.WriteString(part.Text)
		}
	}
	return text.String(), nil
}
