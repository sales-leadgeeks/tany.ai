package externalsync_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/externalsync"
	"github.com/tanydotai/tanyai/backend/internal/services/ingest"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

type fetcher func(ingest.Source) (ingest.Result, error)

func (f fetcher) Sync(_ context.Context, source ingest.Source) (ingest.Result, error) {
	return f(source)
}

func newSyncer(t *testing.T, fetch fetcher, names ...string) (*externalsync.Syncer, []models.ExternalSource, *int) {
	t.Helper()
	ctx, db := testdb.Context(t), testdb.New(t)
	invalidations := new(int)
	syncer := &externalsync.Syncer{
		Sources: repos.NewExternalSourceRepository(db), Items: repos.NewExternalItemRepository(db),
		Fetcher: fetch, Invalidate: func(context.Context) { *invalidations++ },
	}
	var sources []models.ExternalSource
	for _, name := range names {
		source, err := syncer.Sources.Create(ctx, models.ExternalSource{Name: name, BaseURL: "https://" + name, SourceType: "auto", Enabled: true})
		require.NoError(t, err)
		sources = append(sources, source)
	}
	return syncer, sources, invalidations
}

func post(source ingest.Source, title string) models.ExternalItem {
	return models.ExternalItem{SourceID: source.ID, Kind: "post", Title: title, URL: source.BaseURL.String() + "post", Hash: title, Visible: true}
}

func TestSyncIsRepeatableAndKeepsHiddenItemsHidden(t *testing.T) {
	ctx := testdb.Context(t)
	title, etag := "Halo", "v1"
	syncer, sources, invalidations := newSyncer(t, func(source ingest.Source) (ingest.Result, error) {
		return ingest.Result{Items: []models.ExternalItem{post(source, title)}, ETag: &etag, FetchedAt: time.Now()}, nil
	}, "blog.example")

	outcome, err := syncer.Sync(ctx, sources[0])
	require.NoError(t, err)
	require.Equal(t, "sync completed", outcome.Message)
	require.Equal(t, 1, outcome.ItemsUpserted)
	require.Equal(t, 1, *invalidations)
	stored, err := syncer.Sources.Get(ctx, sources[0].ID)
	require.NoError(t, err)
	require.Equal(t, "v1", *stored.ETag)
	require.NotNil(t, stored.LastSyncedAt)

	list := func() []repos.ExternalItemWithSource {
		items, _, err := syncer.Items.List(ctx, repos.ExternalItemListParams{ListParams: repos.ListParams{Limit: 10}})
		require.NoError(t, err)
		return items
	}
	_, err = syncer.Items.SetVisibility(ctx, list()[0].ID, false)
	require.NoError(t, err)

	title = "Halo lagi"
	_, err = syncer.Sync(ctx, sources[0])
	require.NoError(t, err)
	items := list()
	require.Len(t, items, 1, "the same page is updated, not added again")
	require.Equal(t, "Halo lagi", items[0].Title)
	require.False(t, items[0].Visible)
}

func TestSyncReadsEverythingAgainAfterAnIncompleteRun(t *testing.T) {
	ctx := testdb.Context(t)
	etag := "v1"
	syncer, sources, _ := newSyncer(t, func(source ingest.Source) (ingest.Result, error) {
		return ingest.Result{Items: []models.ExternalItem{post(source, "Halo")}, ETag: &etag, FailedPages: 2, FetchedAt: time.Now()}, nil
	}, "blog.example")

	outcome, err := syncer.Sync(ctx, sources[0])
	require.NoError(t, err)
	require.Contains(t, outcome.Message, "2 pages could not be read")
	stored, err := syncer.Sources.Get(ctx, sources[0].ID)
	require.NoError(t, err)
	require.Nil(t, stored.ETag)
}

func TestSyncReportsUnchangedSources(t *testing.T) {
	syncer, sources, invalidations := newSyncer(t, func(ingest.Source) (ingest.Result, error) {
		return ingest.Result{}, ingest.ErrNotModified
	}, "blog.example")
	outcome, err := syncer.Sync(testdb.Context(t), sources[0])
	require.NoError(t, err)
	require.Equal(t, "no changes", outcome.Message)
	require.Zero(t, *invalidations)
}

func TestSyncAllContinuesAfterAFailure(t *testing.T) {
	ctx := testdb.Context(t)
	syncer, sources, _ := newSyncer(t, func(source ingest.Source) (ingest.Result, error) {
		if source.Name == "broken.example" {
			return ingest.Result{}, errors.New("no sitemap")
		}
		return ingest.Result{Items: []models.ExternalItem{post(source, "Halo")}, FetchedAt: time.Now()}, nil
	}, "broken.example", "disabled.example", "works.example")
	_, err := syncer.Sources.SetEnabled(ctx, sources[1].ID, false)
	require.NoError(t, err)

	reports, err := syncer.SyncAll(ctx)
	require.ErrorContains(t, err, "broken.example: no sitemap")
	require.Len(t, reports, 2)
	require.Equal(t, "no sitemap", reports[0].Error)
	require.Equal(t, 1, reports[1].ItemsUpserted)
	require.NotEqual(t, uuid.Nil.String(), reports[1].ID)
}
