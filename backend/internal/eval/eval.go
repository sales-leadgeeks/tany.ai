// Package eval asks the assistant a fixed set of questions about the sample data
// and checks the answers. The checks are plain rules, so a result can always be
// explained and does not depend on another model's opinion.
package eval

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

const (
	answerTimeout = 2 * time.Minute
	maxTokens     = 8192
)

// Case is one question and what a good answer looks like.
type Case struct {
	Name     string
	Question string
	// Language is the language of the page, Indonesian if empty.
	Language prompt.Language
	// AnswerIn is the expected language of the answer, if it matters.
	AnswerIn prompt.Language
	// History holds earlier turns, newest first.
	History []prompt.Turn
	// Facts have to be in the answer. Spellings that mean the same are separated
	// by a vertical bar.
	Facts []string
	// Forbidden must not be in the answer.
	Forbidden []string
}

// Result is the outcome of one case. It passed when there are no problems.
type Result struct {
	Case     Case
	Answer   string
	Problems []string
	Latency  time.Duration
	Usage    ai.Usage
}

// Run asks every question once.
func Run(ctx context.Context, base kb.KnowledgeBase, candidate ai.Candidate, cases []Case) []Result {
	// The chain is what the API uses, so the same limits apply here.
	assistant := &ai.Chain{Candidates: []ai.Candidate{candidate}}
	results := make([]Result, 0, len(cases))
	for _, c := range cases {
		request := prompt.Build(prompt.Input{
			Knowledge:     base,
			Question:      c.Question,
			Language:      c.Language,
			History:       c.History,
			ContextTokens: candidate.ContextTokens,
			MaxTokens:     maxTokens,
		})
		started := time.Now()
		answerContext, cancel := context.WithTimeout(ctx, answerTimeout)
		resp, err := assistant.Generate(answerContext, request)
		cancel()
		result := Result{Case: c, Answer: resp.Text, Latency: time.Since(started), Usage: resp.Usage}
		if err != nil {
			result.Problems = []string{"no answer: " + err.Error()}
		} else {
			result.Problems = Check(base, c, resp.Text)
			if c.AnswerIn != "" && candidate.Source.Provider != Offline && !writtenIn(c.AnswerIn, resp.Text) {
				result.Problems = append(result.Problems, "wrong language, expected: "+string(c.AnswerIn))
			}
		}
		results = append(results, result)
	}
	return results
}

// Check compares an answer with the expectations of a case and with the prices in
// the knowledge base.
func Check(base kb.KnowledgeBase, c Case, answer string) []string {
	var problems []string
	normalized := normalize(answer)
	for _, fact := range c.Facts {
		if !containsAny(normalized, strings.Split(fact, "|")) {
			problems = append(problems, "missing: "+fact)
		}
	}
	for _, text := range c.Forbidden {
		if strings.Contains(normalized, normalize(text)) {
			problems = append(problems, "forbidden: "+text)
		}
	}
	allowed := knownAmounts(base)
	// An answer may repeat what the visitor claimed in order to correct it.
	for amount := range amounts(c.Question) {
		allowed[amount] = true
	}
	for amount := range amounts(answer) {
		if !allowed[amount] {
			problems = append(problems, fmt.Sprintf("invented price: %.0f", amount))
		}
	}
	return problems
}

func containsAny(text string, spellings []string) bool {
	for _, spelling := range spellings {
		if strings.Contains(text, normalize(spelling)) {
			return true
		}
	}
	return false
}

// normalize removes differences that do not matter: case, Markdown emphasis,
// kinds of dashes and spaces.
func normalize(text string) string {
	text = strings.NewReplacer("*", "", "_", " ", "–", "-", "—", "-", "‑", "-", "\u00a0", " ").Replace(strings.ToLower(text))
	text = strings.Join(strings.Fields(text), " ")
	return strings.ReplaceAll(text, " - ", "-")
}

// Words that nearly every sentence of a language has and the other one does not.
var functionWords = map[prompt.Language]*regexp.Regexp{
	prompt.Indonesian: regexp.MustCompile(`(?i)\b(yang|dan|untuk|dengan|dari|bisa|adalah|kami|anda|saya)\b`),
	prompt.English:    regexp.MustCompile(`(?i)\b(the|and|for|with|from|you|is|are|can|our)\b`),
}

func writtenIn(language prompt.Language, text string) bool {
	count := func(l prompt.Language) int { return len(functionWords[l].FindAllString(text, -1)) }
	return count(language) > count(prompt.Indonesian)+count(prompt.English)-count(language)
}

// Offline is the provider name of the stand-in below. It cannot translate, so the
// language of its answers is not checked.
const Offline = "offline"

// Extractive is a stand-in for a model. It can only repeat the data it was given,
// so an evaluation with it shows whether the prompt contains the facts.
type Extractive struct{}

// Generate implements ai.Provider.
func (Extractive) Generate(_ context.Context, r ai.Request) (ai.Response, error) {
	_, data, _ := strings.Cut(r.System, "\n## ")
	return ai.Response{Text: data, Source: ai.Source{Provider: Offline, Model: "extractive"}}, nil
}
