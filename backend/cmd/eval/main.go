// Command eval asks an AI model questions about the sample data and checks the
// answers. Without flags it runs offline and checks only the prompt.
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strings"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/assistant"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/eval"
	"github.com/tanydotai/tanyai/backend/internal/seed"
)

func main() {
	provider := flag.String("provider", "", "provider to test, e.g. openai; empty runs offline")
	model := flag.String("model", "", "model to test; empty uses the provider's default")
	verbose := flag.Bool("v", false, "print every answer")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	passed, err := run(ctx, *provider, *model, *verbose)
	if err != nil {
		fmt.Fprintln(os.Stderr, "eval:", err)
		os.Exit(2)
	}
	if !passed {
		os.Exit(1)
	}
}

func run(ctx context.Context, provider, model string, verbose bool) (bool, error) {
	base, err := seed.KnowledgeBase()
	if err != nil {
		return false, err
	}
	cfg, err := config.LoadAI()
	if err != nil {
		return false, err
	}
	candidate := ai.Candidate{Source: ai.Source{Provider: eval.Offline, Model: "extractive"}, Provider: ai.Streaming(eval.Extractive{})}
	if provider != "" {
		settings, known := cfg.Providers[provider]
		if !known {
			return false, fmt.Errorf("unknown provider %q", provider)
		}
		if !settings.Configured {
			return false, fmt.Errorf("%s is not set", settings.Setting)
		}
		if model == "" {
			model = settings.ChatModel
		}
		candidate = assistant.Candidate(cfg, provider, model)
	}

	fmt.Printf("%s/%s\n\n", candidate.Source.Provider, candidate.Source.Model)
	var (
		usage  ai.Usage
		passed int
	)
	results := eval.Run(ctx, base, candidate, eval.Cases)
	for _, result := range results {
		mark := "PASS"
		if len(result.Problems) > 0 {
			mark = "FAIL"
		} else {
			passed++
		}
		fmt.Printf("%s  %-42s %6s\n", mark, result.Case.Name, result.Latency.Round(100*time.Millisecond))
		for _, problem := range result.Problems {
			fmt.Printf("      %s\n", problem)
		}
		if verbose || (len(result.Problems) > 0 && result.Answer != "" && provider != "") {
			fmt.Printf("      > %s\n", strings.ReplaceAll(result.Answer, "\n", "\n      > "))
		}
		usage.PromptTokens += result.Usage.PromptTokens
		usage.CachedTokens += result.Usage.CachedTokens
		usage.CompletionTokens += result.Usage.CompletionTokens
		usage.ThoughtTokens += result.Usage.ThoughtTokens
	}
	fmt.Printf("\n%d of %d passed", passed, len(results))
	if cost, known := cfg.Prices.Cost(candidate.Source, usage); known && cost > 0 {
		fmt.Printf(", about $%.4f", cost)
	}
	fmt.Println()
	return passed == len(results), nil
}
