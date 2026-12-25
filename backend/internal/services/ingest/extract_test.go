package ingest

import (
	"context"
	"errors"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func jsonLD(blocks ...string) func() (int, string) {
	page := "<html>"
	for _, block := range blocks {
		page += `<script type="application/ld+json">` + block + `</script>`
	}
	return text(http.StatusOK, page+"</html>")
}

func TestSyncReadsWhatPagesSayAboutThemselves(t *testing.T) {
	service, source := site(t, map[string]func() (int, string){
		// The first address is an index that also names sitemaps nobody may read.
		"/sitemap-index.xml": text(http.StatusOK, `<sitemapindex>
			<sitemap><loc>https://evil.example/sitemap.xml</loc></sitemap><sitemap><loc> </loc></sitemap>
			<sitemap><loc>/missing.xml</loc></sitemap><sitemap><loc>/pages.xml</loc></sitemap></sitemapindex>`),
		"/pages.xml": text(http.StatusOK, `<urlset><url><loc>/a</loc></url><url><loc>/services/b</loc></url><url><loc></loc></url>
			<url><loc>https://evil.example/c</loc></url><url><loc>/a</loc></url></urlset>`),
		"/a": jsonLD(
			`[{"@type":"Project","name":"One","datePublished":"2026-02"},{"@type":"Offer","title":"Two","datePublished":"someday"},"text",{"@type":"Article"}]`,
			`{broken`, ` `, `{"name":42,"headline":"Three","articleBody":"Body"}`),
		"/services/b": jsonLD(`{"@type":"Article","name":"Four"}`),
	})
	result, err := service.Sync(context.Background(), source)
	require.NoError(t, err)
	require.Zero(t, result.FailedPages)
	kinds := map[string]string{}
	for _, item := range result.Items {
		kinds[item.Title] = item.Kind
	}
	require.Equal(t, map[string]string{"One": "project", "Two": "service", "42": "post", "Four": "service"}, kinds)
	require.Len(t, result.Items, 4, "a page that is listed twice counts once")
	require.Equal(t, time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC), *result.Items[0].PublishedAt)
	require.Nil(t, result.Items[1].PublishedAt)
	require.Equal(t, "Body", *result.Items[2].Content)
}

func TestSyncStopsAtTheLimit(t *testing.T) {
	service, source := site(t, map[string]func() (int, string){
		"/sitemap.xml": sitemap("/a", "/b", "/c"),
		"/a":           jsonLD(`[{"name":"1"},{"name":"2"},{"name":"3"}]`),
	})
	service.maxPages = 2
	result, err := service.Sync(context.Background(), source)
	require.NoError(t, err)
	require.Len(t, result.Items, 2)
}

func TestSyncNeedsAUsableSitemap(t *testing.T) {
	for name, page := range map[string]func() (int, string){
		"missing":   text(http.StatusNotFound, ""),
		"empty":     sitemap(),
		"not XML":   text(http.StatusOK, "hello"),
		"cut off":   text(http.StatusOK, "<urlset><url>"),
		"some HTML": text(http.StatusOK, "<html></html>"),
	} {
		service, source := site(t, map[string]func() (int, string){"/sitemap.xml": page})
		_, err := service.Sync(context.Background(), source)
		require.ErrorContains(t, err, "no sitemap available", name)
	}
	_, err := NewService(0, 0, nil).Sync(context.Background(), Source{})
	require.ErrorContains(t, err, "base url missing")
}

// The address is checked when it is validated and again when the connection is made.
// DNS may answer differently the second time.
func TestConnectionsOnlyGoToPublicAddresses(t *testing.T) {
	service := NewService(time.Second, 60, []string{"allowed.example"})
	answer, failure := []net.IP{net.ParseIP("169.254.169.254")}, error(nil)
	service.lookupIP = func(context.Context, string, string) ([]net.IP, error) { return answer, failure }
	dial := func(address string) error {
		conn, err := service.dialContext(context.Background(), "tcp", address)
		if err == nil {
			_ = conn.Close()
		}
		return err
	}
	require.ErrorContains(t, dial("allowed.example:443"), "blocked IP")
	require.ErrorContains(t, dial("127.0.0.1:443"), "blocked external source IP")
	require.ErrorContains(t, dial("metadata.google.internal:443"), "blocked external source host")
	require.ErrorContains(t, dial("api.localhost:443"), "blocked external source host")
	require.ErrorContains(t, dial("no port"), "invalid external source address")
	answer = nil
	require.ErrorContains(t, dial("allowed.example:443"), "no public address")
	failure = errors.New("no such host")
	require.ErrorIs(t, dial("allowed.example:443"), failure)
}
