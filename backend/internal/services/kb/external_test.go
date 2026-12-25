package kb

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestSyncedItemsJoinTheOwnersContent(t *testing.T) {
	db := sampleDatabase(t)
	db.MustExec(`INSERT INTO external_sources (id, name, base_url, source_type, enabled) VALUES
		('10000000-0000-0000-0000-000000000001', 'Blog', 'https://blog.example', 'auto', TRUE),
		('10000000-0000-0000-0000-000000000002', 'Off', 'https://off.example', 'auto', FALSE)`)
	db.MustExec(`INSERT INTO external_items (source_id, kind, title, url, summary, content, hash, visible, published_at) VALUES
		('10000000-0000-0000-0000-000000000001', 'project', 'Synced project', 'https://blog.example/p', NULL, 'From the content', 'h1', TRUE, NULL),
		('10000000-0000-0000-0000-000000000001', 'service', 'Synced service', 'https://blog.example/s', 'Summary', 'Content', 'h2', TRUE, NULL),
		('10000000-0000-0000-0000-000000000001', 'post', 'New post', 'https://blog.example/new', NULL, NULL, 'h3', TRUE, '2026-02-01'),
		('10000000-0000-0000-0000-000000000001', 'post', 'Old post', 'https://blog.example/old', NULL, NULL, 'h4', TRUE, '2026-01-01'),
		('10000000-0000-0000-0000-000000000001', 'post', 'Hidden post', 'https://blog.example/hidden', NULL, NULL, 'h5', FALSE, NULL),
		('10000000-0000-0000-0000-000000000002', 'post', 'Post of a source that is off', 'https://off.example/p', NULL, NULL, 'h6', TRUE, NULL)`)
	data, _, _ := get(t, NewAggregator(db, time.Minute))

	require.Len(t, data.Projects, 2)
	require.Equal(t, "Shop", data.Projects[0].Title, "the owner's own work comes first")
	require.Equal(t, "From the content", data.Projects[1].Description)
	require.Equal(t, "https://blog.example/p", data.Projects[1].ProjectURL)
	require.Equal(t, "Summary", data.Services[1].Description)
	require.Len(t, data.Posts, 2)
	require.Equal(t, "New post", data.Posts[0].Title)
	require.Equal(t, "Blog", data.Posts[0].Source)
	requireNoNull(t, data)
}

// The public page goes through every list, and the contract promises lists. A null
// from a new installation or a synced project once took the whole page down.
func TestListsAreNeverNull(t *testing.T) {
	db := testdb.New(t)
	empty, _, _ := get(t, NewAggregator(db, time.Minute))
	requireNoNull(t, empty)
	require.NotContains(t, marshal(t, empty), "0001-01-01", "a date that is unknown must be missing")

	db.MustExec(`INSERT INTO projects (title, tech_stack) VALUES ('Without technologies', NULL)`)
	data, _, _ := get(t, NewAggregator(db, time.Minute))
	requireNoNull(t, data)
}

func marshal(t *testing.T, data KnowledgeBase) string {
	t.Helper()
	payload, err := json.Marshal(data)
	require.NoError(t, err)
	return string(payload)
}

func requireNoNull(t *testing.T, data KnowledgeBase) {
	t.Helper()
	require.NotContains(t, marshal(t, data), "null")
}

func TestInvalidateForgetsTheCopyWhenTheDatabaseIsAway(t *testing.T) {
	db := sampleDatabase(t)
	a := NewAggregator(db, time.Minute)
	require.Equal(t, time.Minute, a.CacheTTL())
	get(t, a)
	require.NoError(t, db.Close())
	require.Error(t, a.Invalidate(testdb.Context(t)))
	_, _, _, err := a.Get(testdb.Context(t))
	require.Error(t, err, "data that is known to be outdated is not an answer")
}

func TestPriceRange(t *testing.T) {
	price := func(value float64) *float64 { return &value }
	require.Nil(t, PriceRange(nil, nil, "IDR"))
	require.Equal(t, []string{"IDR 1500000"}, PriceRange(price(1.5e6), nil, "IDR"))
	require.Equal(t, []string{"IDR 10"}, PriceRange(price(10), price(10), "IDR"))
	require.Equal(t, []string{"9.5", "20"}, PriceRange(price(9.5), price(20), ""))
}
