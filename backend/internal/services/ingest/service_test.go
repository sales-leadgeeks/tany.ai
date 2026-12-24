package ingest

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func TestServiceSyncProjects(t *testing.T) {
	etagValue := `"abc123"`
	projectHTML := `<!DOCTYPE html><html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"CreativeWork","name":"Test Project","headline":"A summary","about":"Detailed body","datePublished":"2024-02-10","image":"https://example.com/image.png"}</script></head><body></body></html>`

	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/robots.txt":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("User-agent: *\nAllow: /\n"))
		case "/sitemap.xml":
			if inm := r.Header.Get("If-None-Match"); inm == etagValue {
				w.WriteHeader(http.StatusNotModified)
				return
			}
			w.Header().Set("ETag", etagValue)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://allowed.example/project/test/</loc></url></urlset>`))
		case "/project/test/":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(projectHTML))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	serverURL, err := url.Parse(server.URL)
	if err != nil {
		t.Fatalf("parse server url: %v", err)
	}
	baseURL, err := url.Parse("https://allowed.example")
	if err != nil {
		t.Fatalf("parse base url: %v", err)
	}

	service := NewService(time.Second, 10000, []string{"allowed.example"})
	service.lookupIP = func(context.Context, string, string) ([]net.IP, error) {
		return []net.IP{net.ParseIP("93.184.216.34")}, nil
	}
	serverTransport := server.Client().Transport
	service.client.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		req.URL.Scheme = serverURL.Scheme
		req.URL.Host = serverURL.Host
		return serverTransport.RoundTrip(req)
	})
	service.client.CheckRedirect = func(req *http.Request, _ []*http.Request) error {
		return service.validateTarget(req.Context(), req.URL)
	}

	source := Source{ID: uuid.New(), Name: "Test", BaseURL: baseURL, SourceType: "auto"}
	result, err := service.Sync(context.Background(), source)
	if err != nil {
		t.Fatalf("sync error: %v", err)
	}
	if len(result.Items) != 1 {
		t.Fatalf("expected 1 item, got %d", len(result.Items))
	}
	item := result.Items[0]
	if item.Kind != "project" {
		t.Fatalf("unexpected kind %s", item.Kind)
	}
	if item.Title != "Test Project" {
		t.Fatalf("unexpected title %s", item.Title)
	}
	if item.Summary == nil || *item.Summary != "A summary" {
		t.Fatalf("unexpected summary %+v", item.Summary)
	}
	if item.Content == nil || *item.Content != "Detailed body" {
		t.Fatalf("unexpected content %+v", item.Content)
	}
	if item.Metadata == nil || item.Metadata["image"] != "https://example.com/image.png" {
		t.Fatalf("expected image metadata, got %+v", item.Metadata)
	}
	if result.ETag == nil || *result.ETag != etagValue {
		t.Fatalf("expected etag in result")
	}

	source.ETag = result.ETag
	if _, err := service.Sync(context.Background(), source); err != ErrNotModified {
		t.Fatalf("expected ErrNotModified, got %v", err)
	}
}

func TestRedirectValidationBlocksPrivateIP(t *testing.T) {
	service := NewService(time.Second, 60, []string{"allowed.example", "127.0.0.1"})
	redirectChecks := service.client.CheckRedirect
	requests := 0
	service.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			requests++
			return &http.Response{
				StatusCode: http.StatusFound,
				Header:     http.Header{"Location": []string{"https://127.0.0.1/internal"}},
				Body:       io.NopCloser(strings.NewReader("")),
				Request:    req,
			}, nil
		}),
		CheckRedirect: redirectChecks,
	}

	target, err := url.Parse("https://allowed.example/start")
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.client.Do(&http.Request{Method: http.MethodGet, URL: target, Header: make(http.Header)})
	if err == nil || !strings.Contains(err.Error(), "blocked external source IP") {
		t.Fatalf("expected private redirect to be blocked, got %v", err)
	}
	if requests != 1 {
		t.Fatalf("redirect target must not be requested, got %d requests", requests)
	}
}

func TestRedirectValidationRequiresHTTPS(t *testing.T) {
	service := NewService(time.Second, 60, []string{"allowed.example", "redirect.example"})
	redirectChecks := service.client.CheckRedirect
	requests := 0
	service.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			requests++
			return &http.Response{
				StatusCode: http.StatusFound,
				Header:     http.Header{"Location": []string{"http://redirect.example/insecure"}},
				Body:       io.NopCloser(strings.NewReader("")),
				Request:    req,
			}, nil
		}),
		CheckRedirect: redirectChecks,
	}

	target, err := url.Parse("https://allowed.example/start")
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.client.Do(&http.Request{Method: http.MethodGet, URL: target, Header: make(http.Header)})
	if err == nil || !strings.Contains(err.Error(), "must use HTTPS") {
		t.Fatalf("expected insecure redirect to be blocked, got %v", err)
	}
	if requests != 1 {
		t.Fatalf("redirect target must not be requested, got %d requests", requests)
	}
}
