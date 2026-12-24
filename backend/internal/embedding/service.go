// Package embedding finds the parts of the knowledge base that are closest to a
// question, so the assistant can pick up the owner's way of speaking.
package embedding

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

const (
	// minScore is the cosine similarity below which a snippet has little to do
	// with the question. Models differ, so it only removes clear misses.
	minScore    = 0.3
	maxSnippets = 5
	// maxCachedQuestions bounds the memory used by the cache.
	maxCachedQuestions = 1000
	defaultCacheTTL    = 24 * time.Hour
)

// Model computes vectors. Vectors of different models cannot be compared.
type Model struct {
	Provider string
	Name     string
	Embed    func(ctx context.Context, text string) ([]float32, error)
}

// Models selects the model to use. It returns ErrProviderMissing when none is
// configured.
type Models interface {
	EmbeddingModel(ctx context.Context) (Model, error)
}

// ErrProviderMissing indicates an embedding provider was not configured.
var ErrProviderMissing = errors.New("embedding provider is not configured")

// Summary captures high level metrics for admin dashboards.
type Summary struct {
	Enabled   bool   `json:"enabled"`
	Provider  string `json:"provider"`
	Model     string `json:"model"`
	Dimension int    `json:"dimension"`
	// Count is the number of vectors of the selected model.
	Count  int64   `json:"count"`
	Weight float64 `json:"weight"`
	// NeedsReindex is true when the selected model has not processed the
	// knowledge base yet, so personalization has no effect.
	NeedsReindex    bool       `json:"needsReindex"`
	LastReindexedAt *time.Time `json:"lastReindexedAt,omitempty"`
	LastResetAt     *time.Time `json:"lastResetAt,omitempty"`
}

// Snippet represents a personalization context fragment returned to the prompt builder.
type Snippet struct {
	Kind     string         `json:"kind"`
	Score    float64        `json:"score"`
	Content  string         `json:"content"`
	Metadata map[string]any `json:"metadata"`
}

// PersonalizationResult returns personalization context for chat prompts.
type PersonalizationResult struct {
	Enabled  bool      `json:"enabled"`
	Weight   float64   `json:"weight"`
	Provider string    `json:"provider"`
	Snippets []Snippet `json:"snippets"`
}

// Options configures the service behaviour.
type Options struct {
	Enabled bool
	// Dimension is the length of every vector.
	Dimension int
	CacheTTL  time.Duration
}

// Service orchestrates embedding management and personalization retrieval. It
// reads the settings from the database every time, so a change made through one
// API instance applies to all of them.
type Service struct {
	repo   Repository
	models Models
	opts   Options

	mu    sync.Mutex
	cache map[[sha256.Size]byte]cacheEntry
}

type cacheEntry struct {
	snippets []Snippet
	expires  time.Time
}

// NewService constructs a Service using the provided repository and models.
func NewService(repo Repository, models Models, opts Options) *Service {
	if opts.CacheTTL <= 0 {
		opts.CacheTTL = defaultCacheTTL
	}
	return &Service{repo: repo, models: models, opts: opts, cache: map[[sha256.Size]byte]cacheEntry{}}
}

// Summary returns high level metrics for the admin UI.
func (s *Service) Summary(ctx context.Context) (Summary, error) {
	cfg, err := s.repo.LoadConfig(ctx)
	if err != nil {
		return Summary{}, err
	}
	summary := Summary{
		Dimension:       s.opts.Dimension,
		Weight:          cfg.Weight,
		LastReindexedAt: cfg.LastReindexedAt,
		LastResetAt:     cfg.LastResetAt,
	}
	model, err := s.models.EmbeddingModel(ctx)
	if err != nil && !errors.Is(err, ErrProviderMissing) {
		return Summary{}, err
	}
	summary.Provider, summary.Model = model.Provider, model.Name
	summary.Enabled = s.opts.Enabled && err == nil
	if summary.Count, err = s.repo.Count(ctx, model); err != nil {
		return Summary{}, err
	}
	summary.NeedsReindex = summary.Enabled && summary.Count == 0
	return summary, nil
}

// SetWeight updates personalization weight and persists it.
func (s *Service) SetWeight(ctx context.Context, weight float64) (float64, error) {
	weight = min(max(weight, 0), 1)
	return weight, s.repo.UpdateConfig(ctx, map[string]any{"weight": weight})
}

// Reset removes all embeddings and records the reset timestamp.
func (s *Service) Reset(ctx context.Context) error {
	if err := s.repo.DeleteAll(ctx); err != nil {
		return err
	}
	return s.repo.UpdateConfig(ctx, map[string]any{"lastResetAt": time.Now().UTC(), "lastReindexedAt": nil})
}

// Reindex computes the vectors of the whole knowledge base with the selected
// model. They replace the previous ones only when all of them are ready, so a
// failed run can be repeated without losing anything.
func (s *Service) Reindex(ctx context.Context, base kb.KnowledgeBase) (int, error) {
	model, err := s.models.EmbeddingModel(ctx)
	if err != nil {
		return 0, err
	}
	entries := gatherEntries(base)
	if len(entries) == 0 {
		return 0, errors.New("no content available for embeddings")
	}
	generated := make([]models.Embedding, 0, len(entries))
	for _, entry := range entries {
		vector, err := s.embed(ctx, model, entry.Content)
		if err != nil {
			return 0, fmt.Errorf("embed %s: %w", entry.Kind, err)
		}
		generated = append(generated, models.Embedding{
			Kind:     entry.Kind,
			RefID:    entry.RefID,
			Content:  entry.Content,
			Vector:   vector,
			Metadata: entry.Metadata,
		})
	}
	if err := s.repo.ReplaceAll(ctx, model, generated); err != nil {
		return 0, err
	}
	return len(generated), s.repo.UpdateConfig(ctx, map[string]any{"lastReindexedAt": time.Now().UTC()})
}

func (s *Service) embed(ctx context.Context, model Model, text string) ([]float32, error) {
	vector, err := model.Embed(ctx, text)
	if err == nil && len(vector) != s.opts.Dimension {
		err = fmt.Errorf("embedding dimension mismatch: expected %d got %d", s.opts.Dimension, len(vector))
	}
	return vector, err
}

// Personalize performs a similarity lookup to enrich prompts.
func (s *Service) Personalize(ctx context.Context, question string) (PersonalizationResult, error) {
	question = strings.TrimSpace(question)
	if !s.opts.Enabled || question == "" {
		return PersonalizationResult{}, nil
	}
	model, err := s.models.EmbeddingModel(ctx)
	if errors.Is(err, ErrProviderMissing) {
		return PersonalizationResult{}, nil
	}
	if err != nil {
		return PersonalizationResult{}, err
	}
	cfg, err := s.repo.LoadConfig(ctx)
	if err != nil {
		return PersonalizationResult{}, err
	}
	result := PersonalizationResult{Enabled: true, Provider: model.Provider, Weight: cfg.Weight}
	if cfg.Weight <= 0 || cfg.LastReindexedAt == nil {
		// Without weight or vectors the lookup would be paid for but not used.
		return result, nil
	}

	key := cacheKey(tenant.ID(ctx), model, *cfg.LastReindexedAt, question)
	if snippets, ok := s.lookupCache(key); ok {
		result.Snippets = snippets
		return result, nil
	}
	vector, err := s.embed(ctx, model, question)
	if err != nil {
		return result, err
	}
	matches, err := s.repo.Similar(ctx, model, vector, maxSnippets, minScore)
	if err != nil {
		return result, err
	}
	result.Snippets = make([]Snippet, 0, len(matches))
	for _, match := range matches {
		result.Snippets = append(result.Snippets, Snippet{
			Kind:     match.Kind,
			Score:    match.Score,
			Content:  match.Content,
			Metadata: match.Metadata,
		})
	}
	s.storeCache(key, result.Snippets)
	return result, nil
}

// cacheKey changes with the model and with every reindex, which makes outdated
// entries unreachable on all API instances at once.
func cacheKey(owner uuid.UUID, model Model, indexed time.Time, question string) [sha256.Size]byte {
	return sha256.Sum256(fmt.Appendf(nil, "%s\n%s\n%s\n%d\n%s", owner, model.Provider, model.Name, indexed.UnixNano(), strings.ToLower(question)))
}

func (s *Service) lookupCache(key [sha256.Size]byte) ([]Snippet, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.cache[key]
	return entry.snippets, ok && time.Now().Before(entry.expires)
}

func (s *Service) storeCache(key [sha256.Size]byte, snippets []Snippet) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.cache) >= maxCachedQuestions {
		// Visitors rarely repeat old questions, so starting over is good enough.
		clear(s.cache)
	}
	s.cache[key] = cacheEntry{snippets: snippets, expires: time.Now().Add(s.opts.CacheTTL)}
}

type entry struct {
	Kind     string
	RefID    *uuid.UUID
	Content  string
	Metadata map[string]any
}

func gatherEntries(base kb.KnowledgeBase) []entry {
	entries := make([]entry, 0, 16)
	profileContent := buildProfileContent(base.Profile)
	if profileContent != "" {
		entries = append(entries, entry{
			Kind:    "profile",
			Content: profileContent,
			Metadata: map[string]any{
				"name":     base.Profile.Name,
				"title":    base.Profile.Title,
				"location": base.Profile.Location,
			},
		})
	}
	for _, service := range base.Services {
		if strings.TrimSpace(service.Name) == "" {
			continue
		}
		var refID *uuid.UUID
		if id, err := uuid.Parse(service.ID); err == nil {
			refID = &id
		}
		entries = append(entries, entry{
			Kind:    "service",
			RefID:   refID,
			Content: buildServiceContent(service),
			Metadata: map[string]any{
				"name":        service.Name,
				"description": service.Description,
				"order":       service.Order,
			},
		})
	}
	for _, project := range base.Projects {
		if strings.TrimSpace(project.Title) == "" {
			continue
		}
		var refID *uuid.UUID
		if id, err := uuid.Parse(project.ID); err == nil {
			refID = &id
		}
		entries = append(entries, entry{
			Kind:    "project",
			RefID:   refID,
			Content: buildProjectContent(project),
			Metadata: map[string]any{
				"title":    project.Title,
				"category": project.Category,
			},
		})
	}
	for _, post := range base.Posts {
		if strings.TrimSpace(post.Title) == "" {
			continue
		}
		var refID *uuid.UUID
		if id, err := uuid.Parse(post.ID); err == nil {
			refID = &id
		}
		entries = append(entries, entry{
			Kind:    "post",
			RefID:   refID,
			Content: buildPostContent(post),
			Metadata: map[string]any{
				"title":  post.Title,
				"source": post.Source,
			},
		})
	}
	return entries
}

func buildProfileContent(profile kb.Profile) string {
	var parts []string
	if strings.TrimSpace(profile.Name) != "" {
		parts = append(parts, fmt.Sprintf("Nama: %s", profile.Name))
	}
	if strings.TrimSpace(profile.Title) != "" {
		parts = append(parts, fmt.Sprintf("Peran: %s", profile.Title))
	}
	if strings.TrimSpace(profile.Location) != "" {
		parts = append(parts, fmt.Sprintf("Berbasis di %s", profile.Location))
	}
	if strings.TrimSpace(profile.Bio) != "" {
		parts = append(parts, fmt.Sprintf("Bio: %s", profile.Bio))
	}
	if len(parts) == 0 {
		return ""
	}
	return "Persona profesional. " + strings.Join(parts, ". ") + "."
}

func buildServiceContent(service kb.Service) string {
	var parts []string
	parts = append(parts, fmt.Sprintf("Layanan: %s", strings.TrimSpace(service.Name)))
	if strings.TrimSpace(service.Description) != "" {
		parts = append(parts, fmt.Sprintf("Deskripsi: %s", service.Description))
	}
	if len(service.PriceRange) > 0 {
		parts = append(parts, fmt.Sprintf("Rentang harga: %s", strings.Join(service.PriceRange, " - ")))
	}
	if strings.TrimSpace(service.DurationLabel) != "" {
		parts = append(parts, fmt.Sprintf("Durasi: %s", service.DurationLabel))
	}
	return strings.Join(parts, ". ") + ". Fokuskan pada manfaat dan hasil nyata."
}

func buildProjectContent(project kb.Project) string {
	var parts []string
	parts = append(parts, fmt.Sprintf("Proyek: %s", strings.TrimSpace(project.Title)))
	if strings.TrimSpace(project.Description) != "" {
		parts = append(parts, fmt.Sprintf("Ringkasan: %s", project.Description))
	}
	if len(project.TechStack) > 0 {
		parts = append(parts, fmt.Sprintf("Teknologi: %s", strings.Join(project.TechStack, ", ")))
	}
	if strings.TrimSpace(project.ProjectURL) != "" {
		parts = append(parts, fmt.Sprintf("URL: %s", project.ProjectURL))
	}
	if project.IsFeatured {
		parts = append(parts, "Prioritas tinggi, tampilkan dengan kebanggaan dan kepercayaan diri")
	}
	return strings.Join(parts, ". ") + ". Tekankan storytelling yang hangat dan solutif."
}

func buildPostContent(post kb.Post) string {
	var parts []string
	parts = append(parts, fmt.Sprintf("Tulisan: %s", strings.TrimSpace(post.Title)))
	if strings.TrimSpace(post.Summary) != "" {
		parts = append(parts, fmt.Sprintf("Inti: %s", post.Summary))
	}
	if strings.TrimSpace(post.Source) != "" {
		parts = append(parts, fmt.Sprintf("Sumber: %s", post.Source))
	}
	if !post.PublishedAt.IsZero() {
		parts = append(parts, fmt.Sprintf("Terbit: %s", post.PublishedAt.Format("2006-01-02")))
	}
	return strings.Join(parts, ". ") + ". Ambil tone yang reflektif dan humanis."
}
