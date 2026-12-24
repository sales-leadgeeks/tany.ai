package storage

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/tanydotai/tanyai/backend/internal/config"
)

type capturedRequest struct {
	method string
	path   string
	header http.Header
	body   string
}

func newObjectServer(t *testing.T, status int) (*httptest.Server, *capturedRequest) {
	t.Helper()
	captured := &capturedRequest{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		*captured = capturedRequest{method: r.Method, path: r.URL.Path, header: r.Header.Clone(), body: string(body)}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, `{"message":"upstream detail"}`)
	}))
	t.Cleanup(server.Close)
	return server, captured
}

func TestS3StoragePut(t *testing.T) {
	server, captured := newObjectServer(t, http.StatusOK)
	store, err := New(config.StorageConfig{Driver: config.StorageDriverS3, S3: config.S3Config{
		Region: "ap-southeast-1", Bucket: "assets", AccessKeyID: "test", SecretAccessKey: "test",
		Endpoint: server.URL, PublicBaseURL: "https://cdn.example.com/",
	}})
	if err != nil {
		t.Fatalf("new storage: %v", err)
	}

	url, err := store.Put(context.Background(), "uploads/a.png", []byte("png-bytes"), "image/png")
	if err != nil {
		t.Fatalf("put: %v", err)
	}
	if url != "https://cdn.example.com/uploads/a.png" {
		t.Fatalf("unexpected public URL %q", url)
	}
	if captured.method != http.MethodPut || captured.path != "/assets/uploads/a.png" {
		t.Fatalf("unexpected request %s %s", captured.method, captured.path)
	}
	// A chunked/trailing-checksum body would break S3-compatible services.
	if captured.body != "png-bytes" {
		t.Fatalf("body was re-encoded: %q", captured.body)
	}
	if got := captured.header.Get("Content-Type"); got != "image/png" {
		t.Fatalf("unexpected content type %q", got)
	}
}

func TestS3StorageDefaultPublicURL(t *testing.T) {
	store, err := NewS3Storage(config.S3Config{Region: "ap-southeast-1", Bucket: "assets", AccessKeyID: "test", SecretAccessKey: "test"})
	if err != nil {
		t.Fatalf("new storage: %v", err)
	}
	if got := store.publicURL("/a.png"); got != "https://assets.s3.ap-southeast-1.amazonaws.com/a.png" {
		t.Fatalf("unexpected public URL %q", got)
	}
}

func TestSupabaseStoragePut(t *testing.T) {
	server, captured := newObjectServer(t, http.StatusOK)
	store, err := New(config.StorageConfig{Driver: config.StorageDriverSupabase, Supabase: config.SupabaseConfig{
		URL: server.URL, Bucket: "assets", ServiceRole: "service-role",
	}})
	if err != nil {
		t.Fatalf("new storage: %v", err)
	}

	url, err := store.Put(context.Background(), "/uploads/a.png", []byte("png-bytes"), "image/png")
	if err != nil {
		t.Fatalf("put: %v", err)
	}
	if want := server.URL + "/storage/v1/object/public/assets/uploads/a.png"; url != want {
		t.Fatalf("expected %q, got %q", want, url)
	}
	if captured.path != "/storage/v1/object/assets/uploads/a.png" || captured.body != "png-bytes" {
		t.Fatalf("unexpected request %s %q", captured.path, captured.body)
	}
	if captured.header.Get("Authorization") != "Bearer service-role" || captured.header.Get("x-upsert") != "false" {
		t.Fatalf("unexpected headers %v", captured.header)
	}
}

func TestStoragePutErrors(t *testing.T) {
	server, _ := newObjectServer(t, http.StatusForbidden)
	stores := map[string]config.StorageConfig{
		"s3": {Driver: config.StorageDriverS3, S3: config.S3Config{
			Region: "ap-southeast-1", Bucket: "assets", AccessKeyID: "test", SecretAccessKey: "test", Endpoint: server.URL,
		}},
		"supabase": {Driver: config.StorageDriverSupabase, Supabase: config.SupabaseConfig{
			URL: server.URL, Bucket: "assets", ServiceRole: "service-role",
		}},
	}
	for name, cfg := range stores {
		t.Run(name, func(t *testing.T) {
			store, err := New(cfg)
			if err != nil {
				t.Fatalf("new storage: %v", err)
			}
			if _, err := store.Put(context.Background(), "a.png", nil, "image/png"); err == nil {
				t.Fatal("expected empty content to be rejected")
			}
			_, err = store.Put(context.Background(), "a.png", []byte("x"), "image/png")
			if err == nil || !strings.Contains(err.Error(), name) {
				t.Fatalf("expected a wrapped %s error, got %v", name, err)
			}
		})
	}
}

func TestNewRejectsIncompleteConfig(t *testing.T) {
	for _, cfg := range []config.StorageConfig{
		{Driver: config.StorageDriverS3},
		{Driver: config.StorageDriverSupabase},
		{Driver: "ftp"},
	} {
		if _, err := New(cfg); err == nil {
			t.Fatalf("expected %q config to be rejected", cfg.Driver)
		}
	}
}
