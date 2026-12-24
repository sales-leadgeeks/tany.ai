package kb

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

type cacheEntry struct {
	data    KnowledgeBase
	etag    string
	expires time.Time
}

// Aggregator loads and caches knowledge base data from the database.
type Aggregator struct {
	db  *sqlx.DB
	ttl time.Duration

	mu                    sync.RWMutex
	cache                 *cacheEntry
	refreshing            bool
	refreshDone           chan struct{}
	generation            uint64
	distributedVersion    int64
	hasDistributedVersion bool
	nextVersionCheck      time.Time
	versionCheckInterval  time.Duration
}

// NewAggregator constructs a new Aggregator with the provided cache TTL.
func NewAggregator(db *sqlx.DB, ttl time.Duration) *Aggregator {
	if ttl <= 0 {
		ttl = time.Minute
	}
	versionCheckInterval := ttl / 2
	if versionCheckInterval <= 0 {
		versionCheckInterval = time.Second
	}
	return &Aggregator{
		db:                   db,
		ttl:                  ttl,
		versionCheckInterval: versionCheckInterval,
	}
}

// Get retrieves the knowledge base, optionally serving it from cache.
// It returns the data, the computed ETag and a boolean indicating a cache hit.
func (a *Aggregator) Get(ctx context.Context) (KnowledgeBase, string, bool, error) {
	for {
		now := time.Now()
		a.mu.RLock()
		entry := a.cache
		fresh := entry != nil && now.Before(entry.expires)
		versionDue := fresh && a.db != nil && !now.Before(a.nextVersionCheck)
		if fresh && !versionDue {
			data := entry.data
			etag := entry.etag
			a.mu.RUnlock()
			return data, etag, true, nil
		}
		a.mu.RUnlock()

		if fresh && versionDue && a.claimVersionCheck(now) {
			changed, err := a.distributedVersionChanged(ctx)
			if err == nil && changed {
				continue
			}
			// A version lookup failure should not turn an otherwise healthy
			// cache into an outage. Retry the lookup on the next interval.
			a.mu.RLock()
			entry = a.cache
			if entry != nil && time.Now().Before(entry.expires) {
				data := entry.data
				etag := entry.etag
				a.mu.RUnlock()
				return data, etag, true, nil
			}
			a.mu.RUnlock()
		}

		a.mu.Lock()
		now = time.Now()
		if entry = a.cache; entry != nil && now.Before(entry.expires) {
			data := entry.data
			etag := entry.etag
			a.mu.Unlock()
			return data, etag, true, nil
		}
		if a.refreshing {
			done := a.refreshDone
			a.mu.Unlock()
			select {
			case <-done:
				continue
			case <-ctx.Done():
				return KnowledgeBase{}, "", false, ctx.Err()
			}
		}
		a.refreshing = true
		a.refreshDone = make(chan struct{})
		done := a.refreshDone
		generation := a.generation
		a.mu.Unlock()

		data, err := a.load(ctx)
		var etag string
		if err == nil {
			etag, err = computeETag(data)
		}

		a.mu.Lock()
		staleDuringLoad := generation != a.generation
		if err == nil && !staleDuringLoad {
			now = time.Now()
			a.cache = &cacheEntry{data: data, etag: etag, expires: now.Add(a.ttl)}
			a.nextVersionCheck = now.Add(a.versionCheckInterval)
		}
		a.refreshing = false
		close(done)
		a.mu.Unlock()

		if err != nil {
			return KnowledgeBase{}, "", false, err
		}
		if staleDuringLoad {
			// A write invalidated the cache while the database read was in
			// flight. Do not publish the stale result; reload once under the
			// normal single-flight path.
			continue
		}
		return data, etag, false, nil
	}
}

// Invalidate clears the in-memory cache so subsequent Get calls refetch data.
func (a *Aggregator) Invalidate() {
	a.mu.Lock()
	a.cache = nil
	a.generation++
	a.nextVersionCheck = time.Now().Add(a.versionCheckInterval)
	a.mu.Unlock()
}

// InvalidateContext invalidates this instance and advances a database-backed
// version used by other instances. In-memory invalidation remains effective if
// the version table is temporarily unavailable.
func (a *Aggregator) InvalidateContext(ctx context.Context) error {
	a.Invalidate()
	if a.db == nil {
		return nil
	}

	var version int64
	err := a.db.GetContext(ctx, &version, `
UPDATE knowledge_base_cache_version
SET version = version + 1, updated_at = NOW()
WHERE id = TRUE
RETURNING version`)
	if err != nil {
		return err
	}

	a.mu.Lock()
	a.distributedVersion = version
	a.hasDistributedVersion = true
	a.nextVersionCheck = time.Now().Add(a.versionCheckInterval)
	a.mu.Unlock()
	return nil
}

func (a *Aggregator) claimVersionCheck(now time.Time) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.db == nil || now.Before(a.nextVersionCheck) {
		return false
	}
	a.nextVersionCheck = now.Add(a.versionCheckInterval)
	return true
}

func (a *Aggregator) distributedVersionChanged(ctx context.Context) (bool, error) {
	var version int64
	if err := a.db.GetContext(ctx, &version, `SELECT version FROM knowledge_base_cache_version WHERE id = TRUE`); err != nil {
		return false, err
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.hasDistributedVersion {
		a.distributedVersion = version
		a.hasDistributedVersion = true
		return false, nil
	}
	if a.distributedVersion == version {
		return false, nil
	}
	a.distributedVersion = version
	a.cache = nil
	a.generation++
	return true, nil
}

// CacheTTL returns the configured cache duration.
func (a *Aggregator) CacheTTL() time.Duration {
	return a.ttl
}

func (a *Aggregator) load(ctx context.Context) (KnowledgeBase, error) {
	profile, err := a.fetchProfile(ctx)
	if err != nil {
		return KnowledgeBase{}, err
	}

	skills, err := a.fetchSkills(ctx)
	if err != nil {
		return KnowledgeBase{}, err
	}

	services, err := a.fetchServices(ctx)
	if err != nil {
		return KnowledgeBase{}, err
	}

	projects, err := a.fetchProjects(ctx)
	if err != nil {
		return KnowledgeBase{}, err
	}

	extServices, extProjects, posts, err := a.fetchExternalItems(ctx)
	if err != nil {
		return KnowledgeBase{}, err
	}

	services = append(services, extServices...)
	projects = append(projects, extProjects...)

	return KnowledgeBase{Profile: profile, Skills: skills, Services: services, Projects: projects, Posts: posts}, nil
}

func (a *Aggregator) fetchProfile(ctx context.Context) (Profile, error) {
	const query = `SELECT id, name, title, bio, email, phone, location, avatar_url, updated_at FROM profile ORDER BY updated_at DESC LIMIT 1`

	var row struct {
		ID        uuid.UUID `db:"id"`
		Name      string    `db:"name"`
		Title     *string   `db:"title"`
		Bio       *string   `db:"bio"`
		Email     *string   `db:"email"`
		Phone     *string   `db:"phone"`
		Location  *string   `db:"location"`
		AvatarURL *string   `db:"avatar_url"`
		UpdatedAt time.Time `db:"updated_at"`
	}

	if err := a.db.GetContext(ctx, &row, query); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Profile{}, nil
		}
		return Profile{}, err
	}

	return Profile{
		Name:      row.Name,
		Title:     deref(row.Title),
		Bio:       deref(row.Bio),
		Email:     deref(row.Email),
		Phone:     deref(row.Phone),
		Location:  deref(row.Location),
		AvatarURL: deref(row.AvatarURL),
		UpdatedAt: row.UpdatedAt,
	}, nil
}

func (a *Aggregator) fetchSkills(ctx context.Context) ([]Skill, error) {
	const query = `SELECT name FROM skills ORDER BY "order" ASC, name ASC`
	var rows []struct {
		Name string `db:"name"`
	}
	if err := a.db.SelectContext(ctx, &rows, query); err != nil {
		return nil, err
	}

	skills := make([]Skill, 0, len(rows))
	for _, row := range rows {
		skills = append(skills, Skill{Name: row.Name})
	}
	return skills, nil
}

func (a *Aggregator) fetchServices(ctx context.Context) ([]Service, error) {
	const query = `SELECT id, name, description, price_min, price_max, currency, duration_label, "order" FROM services WHERE is_active = TRUE ORDER BY "order" ASC, name ASC`
	var rows []struct {
		ID            uuid.UUID `db:"id"`
		Name          string    `db:"name"`
		Description   *string   `db:"description"`
		PriceMin      *float64  `db:"price_min"`
		PriceMax      *float64  `db:"price_max"`
		Currency      *string   `db:"currency"`
		DurationLabel *string   `db:"duration_label"`
		Order         int       `db:"order"`
	}
	if err := a.db.SelectContext(ctx, &rows, query); err != nil {
		return nil, err
	}

	services := make([]Service, 0, len(rows))
	for _, row := range rows {
		services = append(services, Service{
			ID:            row.ID.String(),
			Name:          row.Name,
			Description:   deref(row.Description),
			Currency:      deref(row.Currency),
			DurationLabel: deref(row.DurationLabel),
			PriceRange:    PriceRange(row.PriceMin, row.PriceMax, deref(row.Currency)),
			Order:         row.Order,
		})
	}
	return services, nil
}

func (a *Aggregator) fetchProjects(ctx context.Context) ([]Project, error) {
	const query = `SELECT id, title, description, tech_stack, project_url, category, duration_label, price_label, budget_label, "order", is_featured FROM projects ORDER BY is_featured DESC, "order" ASC, title ASC`
	var rows []struct {
		ID            uuid.UUID      `db:"id"`
		Title         string         `db:"title"`
		Description   *string        `db:"description"`
		TechStack     pq.StringArray `db:"tech_stack"`
		ProjectURL    *string        `db:"project_url"`
		Category      *string        `db:"category"`
		DurationLabel *string        `db:"duration_label"`
		PriceLabel    *string        `db:"price_label"`
		BudgetLabel   *string        `db:"budget_label"`
		Order         int            `db:"order"`
		IsFeatured    bool           `db:"is_featured"`
	}
	if err := a.db.SelectContext(ctx, &rows, query); err != nil {
		return nil, err
	}

	projects := make([]Project, 0, len(rows))
	for _, row := range rows {
		projects = append(projects, Project{
			ID:            row.ID.String(),
			Title:         row.Title,
			Description:   deref(row.Description),
			TechStack:     []string(row.TechStack),
			ProjectURL:    deref(row.ProjectURL),
			Category:      deref(row.Category),
			DurationLabel: deref(row.DurationLabel),
			PriceLabel:    deref(row.PriceLabel),
			BudgetLabel:   deref(row.BudgetLabel),
			IsFeatured:    row.IsFeatured,
			Order:         row.Order,
		})
	}
	return projects, nil
}

func (a *Aggregator) fetchExternalItems(ctx context.Context) ([]Service, []Project, []Post, error) {
	const query = `SELECT i.id, i.kind, i.title, i.url, i.summary, i.content, i.metadata, i.published_at, i.updated_at, s.name AS source_name
FROM external_items i
JOIN external_sources s ON s.id = i.source_id
WHERE i.visible = TRUE AND s.enabled = TRUE
ORDER BY COALESCE(i.published_at, i.updated_at) DESC`

	var rows []struct {
		ID          uuid.UUID      `db:"id"`
		Kind        string         `db:"kind"`
		Title       string         `db:"title"`
		URL         string         `db:"url"`
		Summary     sql.NullString `db:"summary"`
		Content     sql.NullString `db:"content"`
		Metadata    models.JSONB   `db:"metadata"`
		PublishedAt sql.NullTime   `db:"published_at"`
		UpdatedAt   time.Time      `db:"updated_at"`
		SourceName  string         `db:"source_name"`
	}

	if err := a.db.SelectContext(ctx, &rows, query); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, nil, nil
		}
		return nil, nil, nil, err
	}

	services := make([]Service, 0)
	projects := make([]Project, 0)
	posts := make([]Post, 0)

	serviceOrder := 1000
	projectOrder := 1000

	for _, row := range rows {
		summary := strings.TrimSpace(row.Summary.String)
		content := strings.TrimSpace(row.Content.String)
		description := summary
		if description == "" {
			description = content
		}
		switch strings.ToLower(strings.TrimSpace(row.Kind)) {
		case "service":
			services = append(services, Service{
				ID:          row.ID.String(),
				Name:        row.Title,
				Description: description,
				Order:       serviceOrder,
			})
			serviceOrder++
		case "project":
			projects = append(projects, Project{
				ID:          row.ID.String(),
				Title:       row.Title,
				Description: description,
				TechStack:   extractStringSlice(row.Metadata, "techStack"),
				ProjectURL:  row.URL,
				IsFeatured:  false,
				Order:       projectOrder,
			})
			projectOrder++
		default:
			published := time.Time{}
			if row.PublishedAt.Valid {
				published = row.PublishedAt.Time
			}
			posts = append(posts, Post{
				ID:          row.ID.String(),
				Title:       row.Title,
				Summary:     description,
				URL:         row.URL,
				Source:      row.SourceName,
				PublishedAt: published,
			})
		}
	}

	return services, projects, posts, nil
}

func extractStringSlice(meta models.JSONB, key string) []string {
	if meta == nil {
		return nil
	}
	raw, ok := meta[key]
	if !ok {
		return nil
	}
	switch value := raw.(type) {
	case []any:
		result := make([]string, 0, len(value))
		for _, item := range value {
			if str := strings.TrimSpace(stringFromAny(item)); str != "" {
				result = append(result, str)
			}
		}
		return result
	case []string:
		result := make([]string, 0, len(value))
		for _, item := range value {
			if str := strings.TrimSpace(item); str != "" {
				result = append(result, str)
			}
		}
		return result
	case string:
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return []string{trimmed}
		}
	}
	return nil
}

func stringFromAny(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case fmt.Stringer:
		return v.String()
	default:
		return ""
	}
}

func computeETag(data KnowledgeBase) (string, error) {
	payload, err := json.Marshal(data)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(payload)
	return "W/\"" + hex.EncodeToString(sum[:]) + "\"", nil
}

func deref[T any](ptr *T) T {
	var zero T
	if ptr == nil {
		return zero
	}
	return *ptr
}

// PriceRange renders the lowest and highest price, e.g. "IDR 5000000". Equal prices
// are listed once.
func PriceRange(min, max *float64, currency string) []string {
	if min == nil && max == nil {
		return nil
	}

	format := func(value *float64) string {
		if value == nil {
			return ""
		}
		return formatPrice(*value, currency)
	}

	minStr := format(min)
	maxStr := format(max)
	values := make([]string, 0, 2)
	if minStr != "" {
		values = append(values, minStr)
	}
	if maxStr != "" && maxStr != minStr {
		values = append(values, maxStr)
	}
	return values
}

func formatPrice(value float64, currency string) string {
	if currency == "" {
		return formatFloat(value)
	}
	return currency + " " + formatFloat(value)
}

func formatFloat(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}
