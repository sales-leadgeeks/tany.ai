package ingest

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestBlockedIPs(t *testing.T) {
	for _, ip := range []string{
		"127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "0.1.2.3",
		"192.0.2.1", "198.18.0.1", "203.0.113.5", "224.0.0.1", "240.0.0.1", "255.255.255.255",
		"::1", "::", "fe80::1", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
		"64:ff9b::a9fe:a9fe", "2002:7f00:1::", "2001:db8::1",
	} {
		require.True(t, isBlockedIP(net.ParseIP(ip)), ip)
	}
	for _, ip := range []string{"93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "172.32.0.1", "100.128.0.1"} {
		require.False(t, isBlockedIP(net.ParseIP(ip)), ip)
	}
	require.True(t, isBlockedIP(nil))
}

func TestValidateTarget(t *testing.T) {
	service := NewService(time.Second, 60, []string{"allowed.example"})
	addresses := []net.IP{net.ParseIP("93.184.216.34")}
	service.lookupIP = func(context.Context, string, string) ([]net.IP, error) { return addresses, nil }
	validate := func(raw string) error {
		target, err := url.Parse(raw)
		require.NoError(t, err)
		return service.validateTarget(context.Background(), target)
	}

	require.NoError(t, validate("https://allowed.example/a"))
	require.NoError(t, validate("https://blog.allowed.example:443/a"))
	for _, raw := range []string{
		"http://allowed.example", "https://user:pass@allowed.example", "https://allowed.example:8443", "https://evil.example",
		"https://notallowed.example", "https://allowed.example.evil.test", "https://127.0.0.1", "ftp://allowed.example", "file:///etc/passwd",
	} {
		require.Error(t, validate(raw), raw)
	}
	require.NotContains(t, validate("https://user:hunter2@allowed.example").Error(), "hunter2")

	addresses = append(addresses, net.ParseIP("10.0.0.1"))
	require.ErrorContains(t, validate("https://allowed.example"), "blocked IP", "one private address is enough")
}

// site serves pages from memory.
func site(t *testing.T, pages map[string]func() (int, string)) (*Service, Source) {
	t.Helper()
	service := NewService(time.Second, 1_000_000, []string{"allowed.example"}, WithRetry(1))
	service.lookupIP = func(context.Context, string, string) ([]net.IP, error) {
		return []net.IP{net.ParseIP("93.184.216.34")}, nil
	}
	service.client.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		status, body := http.StatusNotFound, ""
		if page, ok := pages[req.URL.Path]; ok {
			status, body = page()
		}
		if status == 0 {
			return nil, fmt.Errorf("connection reset")
		}
		header := http.Header{}
		if status == http.StatusFound {
			header.Set("Location", body)
		}
		return &http.Response{StatusCode: status, Header: header, Body: io.NopCloser(strings.NewReader(body)), Request: req}, nil
	})
	base, err := url.Parse("https://allowed.example")
	require.NoError(t, err)
	return service, Source{ID: uuid.New(), Name: "Test", BaseURL: base}
}

func text(status int, body string) func() (int, string) {
	return func() (int, string) { return status, body }
}

func sitemap(paths ...string) func() (int, string) {
	var urls strings.Builder
	for _, path := range paths {
		fmt.Fprintf(&urls, "<url><loc>https://allowed.example%s</loc></url>", path)
	}
	return text(http.StatusOK, "<urlset>"+urls.String()+"</urlset>")
}

func article(title string) func() (int, string) {
	return text(http.StatusOK, `<script type="application/ld+json">{"@type":"Article","headline":"`+title+`","description":"`+strings.Repeat("a", 5000)+`"}</script>`)
}

func TestSyncCountsPagesThatCouldNotBeRead(t *testing.T) {
	service, source := site(t, map[string]func() (int, string){
		"/robots.txt":  text(http.StatusOK, "User-agent: *\nDisallow: /private"),
		"/sitemap.xml": sitemap("/ok", "/down", "/reset", "/gone", "/private"),
		"/ok":          article("Q&amp;A &lt;b&gt;tebal&lt;/b&gt;"),
		"/down":        text(http.StatusBadGateway, ""),
		"/reset":       text(0, ""),
	})
	result, err := service.Sync(context.Background(), source)
	require.NoError(t, err)
	require.Len(t, result.Items, 1)
	require.Equal(t, 2, result.FailedPages, "missing and disallowed pages are not failures")
	require.Equal(t, "Q&A <b>tebal</b>", result.Items[0].Title, "stored as text, not as escaped HTML")
	require.Len(t, *result.Items[0].Summary, len("Q&A <b>tebal</b>"))
}

func TestSyncStopsWhenItIsCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	service, source := site(t, map[string]func() (int, string){
		"/sitemap.xml": sitemap("/a", "/b"),
		"/a":           func() (int, string) { cancel(); return article("A")() },
		"/b":           article("B"),
	})
	_, err := service.Sync(ctx, source)
	require.ErrorIs(t, err, context.Canceled, "half a result must not count as a sync")
}

func TestSyncSurvivesHostileSitemapsAndRedirects(t *testing.T) {
	requests := 0
	loop := func() (int, string) {
		requests++
		return http.StatusOK, "<sitemapindex><sitemap><loc>https://allowed.example/sitemap.xml</loc></sitemap><sitemap><loc>https://allowed.example/sitemap.xml</loc></sitemap></sitemapindex>"
	}
	service, source := site(t, map[string]func() (int, string){"/sitemap.xml": loop})
	_, err := service.Sync(context.Background(), source)
	require.Error(t, err)
	require.Less(t, requests, 10)

	redirects := 0
	service, source = site(t, map[string]func() (int, string){
		"/sitemap.xml": sitemap("/loop"),
		"/loop":        func() (int, string) { redirects++; return http.StatusFound, "https://allowed.example/loop" },
	})
	result, err := service.Sync(context.Background(), source)
	require.NoError(t, err)
	require.Equal(t, 1, result.FailedPages)
	require.LessOrEqual(t, redirects, maxRedirects+1)
}
