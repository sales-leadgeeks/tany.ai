package ai

import "cmp"

// Price is what a provider charges in US dollars per million tokens.
type Price struct {
	Input float64 `json:"input"`
	// CachedInput is the reduced price of input the provider had cached. Zero
	// means that no reduction is known and Input applies.
	CachedInput float64 `json:"cachedInput,omitempty"`
	Output      float64 `json:"output"`
}

// PriceTable maps "provider/model" to its price.
type PriceTable map[string]Price

// DefaultPrices are the list prices of commonly used models, taken from the
// providers' price pages on 2026-12-24. They only serve to estimate costs; the
// AI_PRICES setting overrides them.
func DefaultPrices() PriceTable {
	return PriceTable{
		// The price from 2027-01-01. Until then it is half.
		"gemini/gemini-3.8-flash":       {Input: 1.50, Output: 7.50},
		"gemini/gemini-embedding-2":     {Input: 0.20},
		"openai/gpt-6-luna":             {Input: 0.10, CachedInput: 0.01, Output: 0.50},
		"openai/gpt-6.1-terra":          {Input: 1, CachedInput: 0.05, Output: 5},
		"openai/gpt-6.2-sol":            {Input: 2, CachedInput: 0.10, Output: 10},
		"openai/gpt-6.2-astra":          {Input: 8, CachedInput: 0.40, Output: 40},
		"openai/text-embedding-3-large": {Input: 0.13},
		"openai/text-embedding-3-small": {Input: 0.02},
		"anthropic/claude-opus-5-6":     {Input: 4, CachedInput: 0.20, Output: 20},
		"anthropic/claude-sonnet-5-6":   {Input: 2, CachedInput: 0.10, Output: 10},
		"anthropic/claude-haiku-5-5":    {Input: 0.10, Output: 0.50},
		"anthropic/claude-fable-5-2":    {Input: 8, CachedInput: 0.20, Output: 40},
	}
}

// Cost estimates the price of one call in US dollars. It reports false when the
// price of the model is unknown.
func (t PriceTable) Cost(source Source, usage Usage) (float64, bool) {
	price, known := t[source.Provider+"/"+source.Model]
	if !known {
		// Models on the owner's own machine cost nothing per token.
		return 0, source.Provider == ProviderOllama || source.Provider == ProviderMock
	}
	cached := cmp.Or(price.CachedInput, price.Input)
	return (float64(usage.PromptTokens-usage.CachedTokens)*price.Input +
		float64(usage.CachedTokens)*cached +
		float64(usage.CompletionTokens+usage.ThoughtTokens)*price.Output) / 1e6, true
}
