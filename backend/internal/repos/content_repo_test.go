package repos_test

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

var firstPage = repos.ListParams{Page: 1, Limit: 50}

// neighbour creates a second tenant and returns a context that acts for it.
func neighbour(t *testing.T, db *sqlx.DB) context.Context {
	t.Helper()
	id := uuid.New()
	db.MustExec(`INSERT INTO tenants (id, name) VALUES ($1, 'Neighbour')`, id)
	return tenant.With(t.Context(), id)
}

func text(value string) sql.NullString { return sql.NullString{String: value, Valid: true} }

func TestServiceRepository(t *testing.T) {
	db := testdb.New(t)
	ctx, other := testdb.Context(t), neighbour(t, db)
	repo := repos.NewServiceRepository(db)
	lookup, positions := repo.(repos.ServiceLookupRepository), repo.(repos.ServiceOrderRepository)

	first, err := repo.Create(ctx, models.Service{Name: "Build", Description: text("d"), PriceMin: sql.NullFloat64{Float64: 1.5, Valid: true}, Currency: text("IDR"), IsActive: true})
	require.NoError(t, err)
	second, err := repo.Create(ctx, models.Service{Name: "Advise", Order: 1})
	require.NoError(t, err)
	found, err := lookup.Get(ctx, first.ID)
	require.NoError(t, err)
	require.Equal(t, first, found)
	next, err := positions.NextOrder(ctx)
	require.NoError(t, err)
	require.Equal(t, 2, next)

	require.NoError(t, repo.Reorder(ctx, []models.Service{{ID: first.ID, Order: 5}, {ID: second.ID, Order: 4}}))
	services, total, err := repo.List(ctx, firstPage)
	require.NoError(t, err)
	require.EqualValues(t, 2, total)
	require.Equal(t, []string{"Advise", "Build"}, []string{services[0].Name, services[1].Name})
	byName := firstPage
	byName.SortField, byName.SortDir = "name", "desc"
	services, _, err = repo.List(ctx, byName)
	require.NoError(t, err)
	require.Equal(t, "Build", services[0].Name)
	_, _, err = repo.List(ctx, repos.ListParams{SortField: "price; DROP TABLE services"})
	require.ErrorIs(t, err, repos.ErrInvalidSortField)

	changed := services[0]
	changed.Name, changed.PriceMin = "Build+", sql.NullFloat64{}
	changed, err = repo.Update(ctx, changed)
	require.NoError(t, err)
	require.Equal(t, "Build+", changed.Name)
	require.False(t, changed.PriceMin.Valid)
	toggled, err := repo.Toggle(ctx, first.ID, nil)
	require.NoError(t, err)
	require.False(t, toggled.IsActive)
	for range 2 {
		on := true
		toggled, err = repo.Toggle(ctx, first.ID, &on)
		require.NoError(t, err)
		require.True(t, toggled.IsActive)
	}

	// Another tenant sees none of it and can change none of it.
	services, total, err = repo.List(other, firstPage)
	require.NoError(t, err)
	require.Empty(t, services)
	require.Zero(t, total)
	next, err = positions.NextOrder(other)
	require.NoError(t, err)
	require.Zero(t, next)
	_, getErr := lookup.Get(other, first.ID)
	_, updateErr := repo.Update(other, first)
	_, toggleErr := repo.Toggle(other, first.ID, nil)
	for _, err := range []error{getErr, updateErr, toggleErr, repo.Delete(other, first.ID), repo.Reorder(other, []models.Service{{ID: first.ID, Order: 9}})} {
		require.ErrorIs(t, err, repos.ErrNotFound)
	}
	unchanged, err := lookup.Get(ctx, first.ID)
	require.NoError(t, err)
	require.Equal(t, toggled, unchanged)

	require.NoError(t, repo.Delete(ctx, first.ID))
	require.ErrorIs(t, repo.Delete(ctx, first.ID), repos.ErrNotFound)
}

func TestProjectRepository(t *testing.T) {
	db := testdb.New(t)
	ctx, other := testdb.Context(t), neighbour(t, db)
	repo := repos.NewProjectRepository(db)
	lookup := repo.(repos.ProjectLookupRepository)

	shop, err := repo.Create(ctx, models.Project{Title: "Shop", Description: text("d"), TechStack: []string{"Go", "React"}, ProjectURL: text("https://shop.example"), Category: text("web")})
	require.NoError(t, err)
	require.Equal(t, []string{"Go", "React"}, []string(shop.TechStack))
	blog, err := repo.Create(ctx, models.Project{Title: "Blog", Order: 1})
	require.NoError(t, err)
	shop.Title, shop.PriceLabel = "Shop 2", text("10jt")
	shop, err = repo.Update(ctx, shop)
	require.NoError(t, err)
	require.Equal(t, "10jt", shop.PriceLabel.String)
	shop, err = repo.SetFeatured(ctx, shop.ID, true)
	require.NoError(t, err)
	require.True(t, shop.IsFeatured)

	// One unknown ID leaves everything where it was.
	require.ErrorIs(t, repo.Reorder(ctx, []models.Project{{ID: shop.ID, Order: 7}, {ID: uuid.New(), Order: 8}}), repos.ErrNotFound)
	projects, _, err := repo.List(ctx, firstPage)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{shop.ID, blog.ID}, []uuid.UUID{projects[0].ID, projects[1].ID})
	require.Zero(t, projects[0].Order)

	projects, total, err := repo.List(other, firstPage)
	require.NoError(t, err)
	require.Empty(t, projects)
	require.Zero(t, total)
	_, getErr := lookup.Get(other, shop.ID)
	_, updateErr := repo.Update(other, shop)
	_, featureErr := repo.SetFeatured(other, shop.ID, false)
	for _, err := range []error{getErr, updateErr, featureErr, repo.Delete(other, shop.ID), repo.Reorder(other, []models.Project{{ID: shop.ID, Order: 9}})} {
		require.ErrorIs(t, err, repos.ErrNotFound)
	}
	unchanged, err := lookup.Get(ctx, shop.ID)
	require.NoError(t, err)
	require.Equal(t, shop, unchanged)
	require.NoError(t, repo.Delete(ctx, shop.ID))
}

func TestSkillRepository(t *testing.T) {
	db := testdb.New(t)
	ctx, other := testdb.Context(t), neighbour(t, db)
	repo := repos.NewSkillRepository(db)

	golang, err := repo.Create(ctx, models.Skill{Name: "Golang"})
	require.NoError(t, err)
	golang.Name = "Go"
	golang, err = repo.Update(ctx, golang)
	require.NoError(t, err)
	require.Equal(t, "Go", golang.Name)
	require.NoError(t, repo.Reorder(ctx, []models.Skill{{ID: golang.ID, Order: 3}}))

	theirs, err := repo.Create(other, models.Skill{Name: "Rust"})
	require.NoError(t, err)
	for owner, want := range map[context.Context]string{ctx: "Go", other: "Rust"} {
		skills, total, err := repo.List(owner, firstPage)
		require.NoError(t, err)
		require.EqualValues(t, 1, total)
		require.Equal(t, want, skills[0].Name)
	}
	_, err = repo.Update(ctx, theirs)
	require.ErrorIs(t, err, repos.ErrNotFound)
	require.ErrorIs(t, repo.Delete(ctx, theirs.ID), repos.ErrNotFound)
	require.NoError(t, repo.Delete(other, theirs.ID))
}

func TestProfileRepository(t *testing.T) {
	db := testdb.New(t)
	ctx, other := testdb.Context(t), neighbour(t, db)
	repo := repos.NewProfileRepository(db)
	_, err := repo.Get(ctx)
	require.ErrorIs(t, err, repos.ErrNotFound)

	created, err := repo.Upsert(ctx, models.Profile{Name: "Sari", Email: "hello@example.com"})
	require.NoError(t, err)
	again, err := repo.Upsert(ctx, models.Profile{Name: "Sari Dewi", Email: "hello@example.com"})
	require.NoError(t, err)
	require.Equal(t, created.ID, again.ID, "a tenant has one profile")

	theirs, err := repo.Upsert(other, models.Profile{Name: "Budi", Email: "hello@example.com"})
	require.NoError(t, err, "tenants may publish the same address")
	require.NotEqual(t, created.ID, theirs.ID)
	_, err = repo.Upsert(other, models.Profile{ID: created.ID, Name: "Hijacked"})
	require.ErrorIs(t, err, repos.ErrNotFound)
	mine, err := repo.Get(ctx)
	require.NoError(t, err)
	require.Equal(t, "Sari Dewi", mine.Name)
}

func TestExternalContentRepositories(t *testing.T) {
	db := testdb.New(t)
	ctx, other := testdb.Context(t), neighbour(t, db)
	sources, items := repos.NewExternalSourceRepository(db), repos.NewExternalItemRepository(db)

	defaults := []models.ExternalSource{{Name: "blog", BaseURL: "https://blog.example", SourceType: "auto", Enabled: true}, {Name: "", BaseURL: "https://nameless.example"}}
	for _, owner := range []context.Context{ctx, other} {
		require.NoError(t, sources.EnsureDefaults(owner, defaults), "tenants may follow the same site")
	}
	defaults[0].Name, defaults[0].BaseURL = "Blog", "https://BLOG.example"
	require.NoError(t, sources.EnsureDefaults(ctx, defaults))
	list, total, err := sources.List(ctx, firstPage)
	require.NoError(t, err)
	require.EqualValues(t, 1, total)
	blog := list[0]
	require.Equal(t, "Blog", blog.Name)
	_, err = sources.Get(other, blog.ID)
	require.ErrorIs(t, err, repos.ErrNotFound)
	etag, now := "v1", time.Now().UTC().Truncate(time.Second)
	require.NoError(t, sources.UpdateSyncState(ctx, blog.ID, &etag, &now, now))
	require.ErrorIs(t, sources.UpdateSyncState(other, blog.ID, &etag, &now, now), repos.ErrNotFound)
	_, err = sources.SetEnabled(other, blog.ID, false)
	require.ErrorIs(t, err, repos.ErrNotFound)
	blog, err = sources.Get(ctx, blog.ID)
	require.NoError(t, err)
	require.True(t, blog.Enabled)
	require.True(t, now.Equal(*blog.LastSyncedAt))

	summary := "About 100% cotton"
	post := models.ExternalItem{SourceID: blog.ID, Kind: "post", Title: "Shirts", URL: "https://blog.example/shirts", Summary: &summary, Hash: "1", Visible: true, PublishedAt: &now}
	page := models.ExternalItem{SourceID: blog.ID, Kind: "project", Title: "Loom", URL: "https://blog.example/loom", Hash: "2", Visible: true}
	require.NoError(t, items.Upsert(ctx, []models.ExternalItem{post, page}))
	require.ErrorIs(t, items.Upsert(other, []models.ExternalItem{post}), repos.ErrNotFound, "an item cannot join a source of somebody else")

	visible := true
	for search, want := range map[string]int64{"": 2, "100%": 1, "100_": 0, "loom": 1} {
		found, total, err := items.List(ctx, repos.ExternalItemListParams{ListParams: firstPage, Visible: &visible, Search: search})
		require.NoError(t, err)
		require.Equal(t, want, total, search)
		require.Len(t, found, int(want))
	}
	found, _, err := items.List(ctx, repos.ExternalItemListParams{ListParams: firstPage, Kind: "POST", SourceID: &blog.ID})
	require.NoError(t, err)
	require.Len(t, found, 1)
	require.Equal(t, "Blog", found[0].SourceName)

	hidden, err := items.SetVisibility(ctx, found[0].ID, false)
	require.NoError(t, err)
	require.False(t, hidden.Visible)
	post.Title = "Better shirts"
	require.NoError(t, items.Upsert(ctx, []models.ExternalItem{post}))
	found, _, err = items.List(ctx, repos.ExternalItemListParams{ListParams: firstPage, Kind: "post"})
	require.NoError(t, err)
	require.Equal(t, "Better shirts", found[0].Title)
	require.False(t, found[0].Visible, "a sync does not undo what the owner hid")

	_, err = items.SetVisibility(other, found[0].ID, true)
	require.ErrorIs(t, err, repos.ErrNotFound)
	_, total, err = items.List(other, repos.ExternalItemListParams{ListParams: firstPage})
	require.NoError(t, err)
	require.Zero(t, total)
}

func TestVisitorDataStaysWithItsTenant(t *testing.T) {
	db := testdb.New(t)
	ctx, other := testdb.Context(t), neighbour(t, db)
	leads, conversations := repos.NewLeadRepository(db), repos.NewConversationRepository(db)
	sessions, history := repos.NewSessionRepository(db), repos.NewChatHistoryRepository(db)

	lead, err := leads.Create(ctx, models.Lead{Name: "Ani", Email: "ani@example.com", Message: "Halo"})
	require.NoError(t, err)
	session, err := sessions.Create(ctx, models.ChatSession{Title: "Harga", OwnerHash: "visitor"})
	require.NoError(t, err)
	for i := range 3 {
		_, err = history.Create(ctx, models.ChatHistory{ChatID: session.ID, UserInput: fmt.Sprint("Q", i), Model: "m", ResponseText: "A", PromptHash: "h"})
		require.NoError(t, err)
	}
	recent, err := history.ListRecentByChat(ctx, session.ID, 2)
	require.NoError(t, err)
	require.Equal(t, []string{"Q2", "Q1"}, []string{recent[0].UserInput, recent[1].UserInput})

	// The same visitor token on the site of another tenant opens nothing.
	_, err = sessions.Open(other, session.ID, "visitor")
	require.ErrorIs(t, err, repos.ErrNotFound)
	_, err = sessions.UpdateTitle(other, session.ID, "visitor", "x")
	require.ErrorIs(t, err, repos.ErrNotFound)
	mine, err := sessions.ListByOwner(other, "visitor", 10)
	require.NoError(t, err)
	require.Empty(t, mine)
	recent, err = history.ListRecentByChat(other, session.ID, 5)
	require.NoError(t, err)
	require.Empty(t, recent)
	require.NoError(t, sessions.Touch(other, session.ID))

	_, err = conversations.Messages(other, session.ID)
	require.ErrorIs(t, err, repos.ErrNotFound)
	for _, err := range []error{sessions.Delete(other, session.ID, "visitor"), conversations.Delete(other, session.ID), leads.Delete(other, lead.ID)} {
		require.ErrorIs(t, err, repos.ErrNotFound)
	}
	for owner, want := range map[context.Context]int{ctx: 1, other: 0} {
		_, total, err := leads.List(owner, firstPage, "")
		require.NoError(t, err)
		require.EqualValues(t, want, total)
		_, total, err = conversations.List(owner, firstPage, "")
		require.NoError(t, err)
		require.EqualValues(t, want, total)
		exported := 0
		require.NoError(t, leads.Each(owner, "", func(models.Lead) error { exported++; return nil }))
		require.NoError(t, conversations.EachMessage(owner, "", func(models.ChatHistory) error { exported++; return nil }))
		require.Equal(t, 4*want, exported)
	}
	require.NoError(t, conversations.Delete(ctx, session.ID))
	require.NoError(t, leads.Delete(ctx, lead.ID))
}

func TestTenantRepository(t *testing.T) {
	db := testdb.New(t)
	ctx := t.Context()
	repo := repos.NewTenantRepository(db)
	db.MustExec(`INSERT INTO users (email, password_hash) VALUES ('Owner@Example.com', 'x')`)

	budi, err := repo.Create(ctx, models.Tenant{Name: "Budi", Domains: []string{"budi.example", "www.budi.example"}}, models.User{Email: "budi@example.com", PasswordHash: "hash"})
	require.NoError(t, err)
	require.Equal(t, []string{"budi@example.com"}, []string(budi.Admins))
	require.Equal(t, []string{"budi.example", "www.budi.example"}, []string(budi.Domains))
	user, roles, err := repos.NewUserRepository(db).GetByEmail(ctx, "budi@example.com")
	require.NoError(t, err)
	require.Equal(t, budi.ID, user.TenantID)
	require.Equal(t, []string{"tenant_admin"}, roles)
	profile, err := repos.NewProfileRepository(db).Get(tenant.With(ctx, budi.ID))
	require.NoError(t, err)
	require.Equal(t, "Budi", profile.Name)

	_, err = repo.Create(ctx, models.Tenant{Name: "Eve", Domains: []string{"budi.example"}}, models.User{Email: "eve@example.com"})
	require.ErrorIs(t, err, repos.ErrDomainTaken)
	_, err = repo.Create(ctx, models.Tenant{Name: "Eve", Domains: []string{"eve.example"}}, models.User{Email: "owner@example.com"})
	require.ErrorIs(t, err, repos.ErrEmailTaken)
	tenants, err := repo.List(ctx)
	require.NoError(t, err)
	require.Len(t, tenants, 2, "a failed attempt leaves nothing behind")
	require.True(t, slices.IndexFunc(tenants, func(t models.Tenant) bool { return t.ID == tenant.Default }) == 0)

	budi.Name, budi.Domains = "Budi Baru", []string{"baru.example"}
	budi, err = repo.Update(ctx, budi)
	require.NoError(t, err)
	require.Equal(t, []string{"baru.example"}, []string(budi.Domains))
	_, err = repo.Update(ctx, models.Tenant{ID: uuid.New(), Name: "x"})
	require.ErrorIs(t, err, repos.ErrNotFound)

	_, err = repos.NewLeadRepository(db).Create(tenant.With(ctx, budi.ID), models.Lead{Name: "Ani"})
	require.NoError(t, err)
	require.NoError(t, repo.Delete(ctx, budi.ID))
	for _, table := range []string{"leads", "profile", "tenant_domains", "user_roles"} {
		var rows int
		require.NoError(t, db.Get(&rows, `SELECT count(*) FROM `+table))
		require.Zero(t, rows, table)
	}
	require.ErrorIs(t, repo.Delete(ctx, budi.ID), repos.ErrNotFound)
}

// Without a tenant there is no data, and nothing can be stored either.
func TestAForgottenTenantLeaksNothing(t *testing.T) {
	db := testdb.New(t)
	repo := repos.NewLeadRepository(db)
	_, err := repo.Create(testdb.Context(t), models.Lead{Name: "Ani"})
	require.NoError(t, err)
	_, total, err := repo.List(t.Context(), firstPage, "")
	require.NoError(t, err)
	require.Zero(t, total)
	_, err = repo.Create(t.Context(), models.Lead{Name: "Lost"})
	require.ErrorContains(t, err, "leads_tenant_id_fkey")
}
