package ai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strings"
)

// EmbeddingDimensions is the length of every vector, whichever model computed
// it, because the database column has a fixed size (ADR-016).
const EmbeddingDimensions = 1536

const maxEmbeddingBodyBytes = 4 << 20

// Embedding is the meaning of a text as a vector of length 1. Only vectors of
// the same model can be compared.
type Embedding struct {
	Vector []float32
	Usage  Usage
}

// Embedder turns text into vectors.
type Embedder interface {
	Embed(ctx context.Context, text string) (Embedding, error)
}

// embeddingWire is what differs between the embedding APIs.
type embeddingWire interface {
	request(text string) (path string, body any)
	read(data []byte) (vector []float32, tokens int, err error)
}

// EmbeddingClient computes embeddings with one model of one provider.
type EmbeddingClient struct {
	provider string
	baseURL  string
	header   http.Header
	http     *http.Client
	wire     embeddingWire
}

// NewGeminiEmbedder uses Google's embedding models.
func NewGeminiEmbedder(o Options) *EmbeddingClient {
	return newEmbeddingClient(ProviderGemini, defaultGeminiURL, o, geminiHeader(o.Key), geminiEmbeddingWire{o.Model})
}

// NewOpenAIEmbedder uses OpenAI's embedding models.
func NewOpenAIEmbedder(o Options) *EmbeddingClient {
	return newEmbeddingClient(ProviderOpenAI, defaultOpenAIURL, o, bearerHeader(o.Key), openAIEmbeddingWire{o.Model})
}

// NewOllamaEmbedder uses embedding models served by Ollama.
func NewOllamaEmbedder(o Options) *EmbeddingClient {
	return newEmbeddingClient(ProviderOllama, defaultOllamaURL, o, ollamaHeader(o.Key), ollamaEmbeddingWire{o.Model})
}

func newEmbeddingClient(provider, defaultURL string, o Options, header http.Header, w embeddingWire) *EmbeddingClient {
	return &EmbeddingClient{
		provider: provider,
		baseURL:  baseURL(o.BaseURL, defaultURL),
		header:   header,
		http:     httpClient(o),
		wire:     w,
	}
}

// Embed implements Embedder.
func (c *EmbeddingClient) Embed(ctx context.Context, text string) (Embedding, error) {
	if text = strings.TrimSpace(text); text == "" {
		return Embedding{}, errors.New("text to embed is empty")
	}
	path, body := c.wire.request(text)
	resp, err := postJSON(ctx, c.http, c.provider, c.baseURL+path, c.header, body)
	if err != nil {
		return Embedding{}, err
	}
	defer resp.Body.Close()
	content, err := io.ReadAll(io.LimitReader(resp.Body, maxEmbeddingBodyBytes))
	if err != nil {
		return Embedding{}, fmt.Errorf("read %s embedding: %w", c.provider, err)
	}
	vector, tokens, err := c.wire.read(content)
	if err != nil {
		return Embedding{}, fmt.Errorf("decode %s embedding: %w", c.provider, err)
	}
	embedding := Embedding{Usage: Usage{PromptTokens: tokens, TotalTokens: tokens}}
	if embedding.Vector, err = fitVector(vector); err != nil {
		return embedding, fmt.Errorf("%s embedding: %w", c.provider, err)
	}
	return embedding, nil
}

// fitVector gives a vector the common length and scales it to length 1. Zeros at
// the end change neither the angle between two vectors nor their distance, so
// models with fewer dimensions lose nothing.
func fitVector(vector []float32) ([]float32, error) {
	if len(vector) == 0 {
		return nil, errors.New("the response has no vector")
	}
	if len(vector) > EmbeddingDimensions {
		return nil, fmt.Errorf("the model returns %d dimensions, at most %d are supported", len(vector), EmbeddingDimensions)
	}
	var sum float64
	for _, value := range vector {
		sum += float64(value) * float64(value)
	}
	if length := math.Sqrt(sum); length > 0 && !math.IsInf(length, 0) && !math.IsNaN(length) {
		fitted := make([]float32, EmbeddingDimensions)
		for i, value := range vector {
			fitted[i] = float32(float64(value) / length)
		}
		return fitted, nil
	}
	return nil, errors.New("the vector has no direction")
}

type geminiEmbeddingWire struct{ model string }

func (w geminiEmbeddingWire) request(text string) (string, any) {
	return "/v1beta/models/" + url.PathEscape(w.model) + ":embedContent", map[string]any{
		"content":            geminiContent{Parts: []geminiPart{{Text: text}}},
		"embedContentConfig": map[string]any{"outputDimensionality": EmbeddingDimensions},
	}
}

func (w geminiEmbeddingWire) read(data []byte) ([]float32, int, error) {
	var document struct {
		Embedding struct {
			Values []float32 `json:"values"`
		} `json:"embedding"`
		UsageMetadata struct {
			PromptTokenCount int `json:"promptTokenCount"`
		} `json:"usageMetadata"`
	}
	err := json.Unmarshal(data, &document)
	return document.Embedding.Values, document.UsageMetadata.PromptTokenCount, err
}

type openAIEmbeddingWire struct{ model string }

func (w openAIEmbeddingWire) request(text string) (string, any) {
	return "/embeddings", map[string]any{"input": text, "model": w.model, "dimensions": EmbeddingDimensions}
}

func (w openAIEmbeddingWire) read(data []byte) ([]float32, int, error) {
	var document struct {
		Data []struct {
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
		Usage struct {
			TotalTokens int `json:"total_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(data, &document); err != nil || len(document.Data) == 0 {
		return nil, 0, err
	}
	return document.Data[0].Embedding, document.Usage.TotalTokens, nil
}

type ollamaEmbeddingWire struct{ model string }

// request asks for no dimensions: Ollama refuses a number above the model's own.
func (w ollamaEmbeddingWire) request(text string) (string, any) {
	return "/api/embed", map[string]any{"input": text, "model": w.model}
}

func (w ollamaEmbeddingWire) read(data []byte) ([]float32, int, error) {
	var document struct {
		Embeddings      [][]float32 `json:"embeddings"`
		PromptEvalCount int         `json:"prompt_eval_count"`
	}
	if err := json.Unmarshal(data, &document); err != nil || len(document.Embeddings) == 0 {
		return nil, 0, err
	}
	return document.Embeddings[0], document.PromptEvalCount, nil
}
