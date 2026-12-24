// Package prompt turns the knowledge base and a conversation into a grounded
// request for an AI provider, and into a deterministic answer when no provider
// is available.
package prompt

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"strings"

	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
)

const (
	// MaxQuestionRunes bounds visitor-controlled text entering the prompt.
	MaxQuestionRunes = 2000
	// MaxSystemRunes bounds the instructions and grounding data. Descriptions
	// are shortened to fit; service names and prices are always kept.
	MaxSystemRunes = 12000
	// MaxHistoryRunes bounds the earlier turns sent along as memory.
	MaxHistoryRunes = 6000

	maxHistoryAnswerRunes = 1200
)

// Turn is one earlier question and answer.
type Turn struct {
	Question string
	Answer   string
}

// Input is everything the prompt depends on.
type Input struct {
	Knowledge       kb.KnowledgeBase
	Question        string
	Language        Language
	Personalization embedding.PersonalizationResult
	// History holds earlier turns, newest first (the order the repository
	// returns them in).
	History []Turn
	// ContextTokens is the size of the model's context window, or zero when it is
	// too large to matter. MaxTokens of it are for the answer.
	ContextTokens int
	MaxTokens     int
}

// Build assembles the system text and the messages for a provider. The visitor's
// text only ever appears in messages, never in the system text.
//
// The data is shortened to fit the context window, but only so far that the
// question fits as well. Earlier turns are dropped by ai.Fit where necessary,
// because that depends on the model that ends up answering.
func Build(in Input) ai.Request {
	question := TruncateRunes(strings.TrimSpace(in.Question), MaxQuestionRunes)
	return ai.Request{
		System:    systemText(in, systemBudget(in, question)),
		Messages:  append(historyMessages(in.History), ai.Message{Role: ai.RoleUser, Content: question}),
		MaxTokens: in.MaxTokens,
	}
}

// budgetMargin covers what a model adds around the texts.
const budgetMargin = 32

// systemBudget returns how many tokens the instructions and data may take.
func systemBudget(in Input, question string) int {
	if in.ContextTokens <= 0 {
		return math.MaxInt
	}
	return in.ContextTokens - ai.OutputReserve(in.ContextTokens, in.MaxTokens) - ai.EstimateTokens(question) - budgetMargin
}

// detail controls how much optional text a rendering of the data includes.
type detail struct {
	description int // runes per service or project description
	bio         int
	posts       int
	snippets    int
}

// detailLevels go from complete to minimal. The first one that fits is used.
var detailLevels = []detail{
	{description: 600, bio: 2000, posts: 10, snippets: 5},
	{description: 240, bio: 800, posts: 5, snippets: 5},
	{description: 100, bio: 400, posts: 3, snippets: 3},
	{description: 0, bio: 200, posts: 0, snippets: 1},
}

func systemText(in Input, budget int) string {
	var text string
	for _, level := range detailLevels {
		text = renderSystem(in, level)
		if runeLen(text) <= MaxSystemRunes && ai.EstimateTokens(text) <= budget {
			return text
		}
	}
	// Services come before projects, so cutting the end loses the least
	// important data first.
	limit := MaxSystemRunes
	for ai.EstimateTokens(TruncateRunes(text, limit)) > budget && limit > 0 {
		limit = limit * 9 / 10
	}
	return TruncateRunes(text, limit)
}

func renderSystem(in Input, level detail) string {
	base := in.Knowledge
	w := writer{texts: textsFor(in.Language), language: in.Language, level: level}
	owner := cmp.Or(strings.TrimSpace(base.Profile.Name), w.texts.ownerless)
	fmt.Fprintf(&w, w.texts.role, owner, owner)
	w.WriteString(w.texts.rules)

	w.profile(base)
	w.services(base.Services)
	w.projects(base.Projects)
	w.posts(base.Posts)
	w.personalization(in.Personalization)
	return strings.TrimSpace(w.String())
}

// writer renders the data in one language and with one level of detail.
type writer struct {
	strings.Builder
	texts    texts
	language Language
	level    detail
}

func (w *writer) profile(base kb.KnowledgeBase) {
	profile, t := base.Profile, w.texts
	fmt.Fprintf(w, "\n## %s\n", t.profile)
	w.field(t.name, profile.Name)
	w.field(t.title, profile.Title)
	w.field(t.location, profile.Location)
	w.field(t.bio, TruncateRunes(oneLine(profile.Bio), w.level.bio))
	w.field("Email", profile.Email)
	w.field(t.phone, profile.Phone)
	if len(base.Skills) > 0 {
		names := make([]string, 0, len(base.Skills))
		for _, skill := range base.Skills {
			names = append(names, skill.Name)
		}
		w.field(t.skills, strings.Join(names, ", "))
	}
}

func (w *writer) services(services []kb.Service) {
	if len(services) == 0 {
		fmt.Fprintf(w, "\n## %s\n%s\n", w.texts.services, w.texts.noServices)
		return
	}
	fmt.Fprintf(w, "\n## %s (%d)\n", w.texts.services, len(services))
	for i, service := range sortedServices(services) {
		fmt.Fprintf(w, "%d. %s", i+1, oneLine(service.Name))
		w.details(serviceFacts(service, w.language), TruncateRunes(oneLine(service.Description), w.level.description))
	}
}

func serviceFacts(service kb.Service, language Language) []string {
	t := textsFor(language)
	var facts []string
	if price := FormatPriceRange(service.PriceRange, language); price != "" {
		facts = append(facts, t.price+": "+price)
	}
	if service.DurationLabel != "" {
		facts = append(facts, t.duration+": "+oneLine(service.DurationLabel))
	}
	return facts
}

func (w *writer) projects(projects []kb.Project) {
	if len(projects) == 0 {
		return
	}
	t := w.texts
	fmt.Fprintf(w, "\n## %s (%d)\n", t.projects, len(projects))
	for i, project := range sortedProjects(projects) {
		fmt.Fprintf(w, "%d. %s", i+1, oneLine(project.Title))
		var facts []string
		for _, fact := range []struct{ label, value string }{
			{t.category, project.Category},
			{t.duration, project.DurationLabel},
			{t.plan, project.PriceLabel},
			{t.budget, project.BudgetLabel},
			{t.technology, strings.Join(project.TechStack, ", ")},
			{"URL", project.ProjectURL},
		} {
			if fact.value != "" {
				facts = append(facts, fact.label+": "+oneLine(fact.value))
			}
		}
		w.details(facts, TruncateRunes(oneLine(project.Description), w.level.description))
	}
}

func (w *writer) posts(posts []kb.Post) {
	posts = latestPosts(posts, w.level.posts)
	if len(posts) == 0 {
		return
	}
	fmt.Fprintf(w, "\n## %s\n", w.texts.posts)
	for _, post := range posts {
		fmt.Fprintf(w, "- %s", oneLine(post.Title))
		var facts []string
		if !post.PublishedAt.IsZero() {
			facts = append(facts, w.texts.published+": "+post.PublishedAt.Format("2006-01-02"))
		}
		if post.URL != "" {
			facts = append(facts, "URL: "+post.URL)
		}
		w.details(facts, TruncateRunes(oneLine(post.Summary), min(w.level.description, 200)))
	}
}

func (w *writer) personalization(personalization embedding.PersonalizationResult) {
	snippets := personalization.Snippets
	if !personalization.Enabled || personalization.Weight <= 0 || len(snippets) == 0 {
		return
	}
	percent := max(int(math.Round(personalization.Weight*100)), 1)
	fmt.Fprintf(w, "\n## "+w.texts.style+"\n", percent)
	for _, snippet := range snippets[:min(len(snippets), w.level.snippets)] {
		fmt.Fprintf(w, "- %s\n", TruncateRunes(oneLine(snippet.Content), 400))
	}
}

func (w *writer) field(label, value string) {
	if value = strings.TrimSpace(value); value != "" {
		fmt.Fprintf(w, "- %s: %s\n", label, value)
	}
}

func (w *writer) details(facts []string, description string) {
	if len(facts) > 0 {
		w.WriteString(" | " + strings.Join(facts, " | "))
	}
	if description != "" {
		w.WriteString("\n   " + description)
	}
	w.WriteString("\n")
}

// historyMessages returns the most recent turns that fit, oldest first.
func historyMessages(turns []Turn) []ai.Message {
	budget := MaxHistoryRunes
	var kept []Turn
	for _, turn := range turns {
		question := TruncateRunes(strings.TrimSpace(turn.Question), MaxQuestionRunes)
		answer := TruncateRunes(strings.TrimSpace(turn.Answer), maxHistoryAnswerRunes)
		if question == "" || answer == "" {
			continue
		}
		cost := runeLen(question) + runeLen(answer)
		if cost > budget {
			break
		}
		budget -= cost
		kept = append(kept, Turn{Question: question, Answer: answer})
	}
	messages := make([]ai.Message, 0, len(kept)*2+1)
	for _, turn := range slices.Backward(kept) {
		messages = append(messages,
			ai.Message{Role: ai.RoleUser, Content: turn.Question},
			ai.Message{Role: ai.RoleAssistant, Content: turn.Answer},
		)
	}
	return messages
}

// AnswerWithoutAI answers from the knowledge base when no AI provider can.
func AnswerWithoutAI(question string, base kb.KnowledgeBase, language Language) string {
	t := textsFor(language)
	var b strings.Builder
	b.WriteString(t.unavailable + "\n\n")
	heading := func(text string) {
		b.WriteString(text)
		if owner := strings.TrimSpace(base.Profile.Name); owner != "" {
			b.WriteString(t.by + owner)
		}
		b.WriteString(":\n\n")
	}
	// Visitors can write in either language on every page.
	asksProjects := containsAny(question, "proyek", "project", "portofolio", "portfolio", "karya")

	switch {
	case asksProjects && len(base.Projects) > 0:
		heading(t.listProjects)
		for _, project := range sortedProjects(base.Projects) {
			fmt.Fprintf(&b, "- **%s**", oneLine(project.Title))
			if project.Description != "" {
				b.WriteString(": " + TruncateRunes(oneLine(project.Description), 160))
			}
			b.WriteString("\n")
		}
	case len(base.Services) > 0:
		heading(t.listServices)
		for _, service := range sortedServices(base.Services) {
			fmt.Fprintf(&b, "- **%s**", oneLine(service.Name))
			if facts := serviceFacts(service, language); len(facts) > 0 {
				b.WriteString(" (" + strings.Join(facts, ", ") + ")")
			}
			b.WriteString("\n")
		}
		if projects := sortedProjects(base.Projects); len(projects) > 0 {
			fmt.Fprintf(&b, "\n%s: %s.\n", t.example, oneLine(projects[0].Title))
		}
	default:
		b.WriteString(t.noData + "\n")
	}

	if posts := latestPosts(base.Posts, 1); len(posts) > 0 {
		fmt.Fprintf(&b, "\n%s: %s.\n", t.latestPost, oneLine(posts[0].Title))
	}
	if contact := cmp.Or(base.Profile.Email, base.Profile.Phone); contact != "" {
		fmt.Fprintf(&b, "\n"+t.contact, contact)
	}
	return strings.TrimSpace(b.String())
}

func containsAny(text string, words ...string) bool {
	text = strings.ToLower(text)
	return slices.ContainsFunc(words, func(word string) bool { return strings.Contains(text, word) })
}

func sortedServices(services []kb.Service) []kb.Service {
	sorted := slices.Clone(services)
	slices.SortStableFunc(sorted, func(a, b kb.Service) int { return cmp.Compare(a.Order, b.Order) })
	return sorted
}

func sortedProjects(projects []kb.Project) []kb.Project {
	sorted := slices.Clone(projects)
	slices.SortStableFunc(sorted, func(a, b kb.Project) int {
		if a.IsFeatured != b.IsFeatured {
			if a.IsFeatured {
				return -1
			}
			return 1
		}
		return cmp.Compare(a.Order, b.Order)
	})
	return sorted
}

func latestPosts(posts []kb.Post, limit int) []kb.Post {
	sorted := slices.Clone(posts)
	slices.SortStableFunc(sorted, func(a, b kb.Post) int {
		return cmp.Or(b.PublishedAt.Compare(a.PublishedAt), cmp.Compare(a.Title, b.Title))
	})
	return sorted[:min(len(sorted), max(limit, 0))]
}
