package ai

import (
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEmbedders(t *testing.T) {
	for _, test := range []struct {
		name     string
		open     func(Options) *EmbeddingClient
		path     string
		key      [2]string
		body     string
		response string
	}{
		{
			name: ProviderGemini, open: NewGeminiEmbedder,
			path:     "/v1beta/models/some-model:embedContent",
			key:      [2]string{"x-goog-api-key", "secret"},
			body:     `{"content":{"parts":[{"text":"hello"}]},"embedContentConfig":{"outputDimensionality":1536}}`,
			response: `{"embedding":{"values":[3,4]},"usageMetadata":{"promptTokenCount":2}}`,
		},
		{
			name: ProviderOpenAI, open: NewOpenAIEmbedder,
			path:     "/embeddings",
			key:      [2]string{"Authorization", "Bearer secret"},
			body:     `{"input":"hello","model":"some-model","dimensions":1536}`,
			response: `{"data":[{"embedding":[3,4]}],"usage":{"prompt_tokens":2,"total_tokens":2}}`,
		},
		{
			name: ProviderOllama, open: NewOllamaEmbedder,
			path:     "/api/embed",
			key:      [2]string{"Authorization", "Bearer secret"},
			body:     `{"input":"hello","model":"some-model"}`,
			response: `{"embeddings":[[3,4]],"prompt_eval_count":2}`,
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			response, status := test.response, http.StatusOK
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				require.Equal(t, test.path, r.URL.RequestURI())
				require.Equal(t, test.key[1], r.Header.Get(test.key[0]))
				body, _ := io.ReadAll(r.Body)
				require.JSONEq(t, test.body, string(body))
				w.WriteHeader(status)
				fmt.Fprint(w, response)
			}))
			t.Cleanup(server.Close)
			client := test.open(Options{Key: "secret", Model: "some-model", BaseURL: server.URL})

			embedding, err := client.Embed(t.Context(), " hello ")
			require.NoError(t, err)
			require.Len(t, embedding.Vector, EmbeddingDimensions)
			require.InDelta(t, 0.6, embedding.Vector[0], 1e-6)
			require.InDelta(t, 0.8, embedding.Vector[1], 1e-6)
			require.Zero(t, embedding.Vector[2])
			require.Equal(t, 2, embedding.Usage.TotalTokens)

			for _, response = range []string{`{}`, `not json`} {
				_, err = client.Embed(t.Context(), "hello")
				require.Error(t, err, response)
			}
			status, response = http.StatusTooManyRequests, `{"error":{"message":"slow down"}}`
			_, err = client.Embed(t.Context(), "hello")
			var failure *APIError
			require.ErrorAs(t, err, &failure)
			require.Equal(t, "slow down", failure.Message)

			_, err = client.Embed(t.Context(), " ")
			require.Error(t, err)
		})
	}
}

func TestFitVectorKeepsAngles(t *testing.T) {
	dot := func(a, b []float32) (sum float64) {
		for i := range a {
			sum += float64(a[i]) * float64(b[i])
		}
		return sum
	}
	a, err := fitVector([]float32{1, 0, 0})
	require.NoError(t, err)
	b, err := fitVector([]float32{5, 5, 0})
	require.NoError(t, err)
	require.InDelta(t, math.Sqrt2/2, dot(a, b), 1e-6, "45 degrees before and after")
}

func TestFitVectorRefusesWhatCannotBeStored(t *testing.T) {
	for name, vector := range map[string][]float32{
		"empty":    nil,
		"zero":     make([]float32, 3),
		"too long": make([]float32, EmbeddingDimensions+1),
	} {
		_, err := fitVector(vector)
		require.Error(t, err, name)
	}
}

func TestDefaultPricesAreComplete(t *testing.T) {
	for name, price := range DefaultPrices() {
		require.Positive(t, price.Input, name)
		require.LessOrEqual(t, price.CachedInput, price.Input, name)
		_, err := json.Marshal(price)
		require.NoError(t, err)
	}
}
