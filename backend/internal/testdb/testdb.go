// Package testdb provides throwaway, fully migrated PostgreSQL databases for
// integration tests.
package testdb

import (
	"context"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/db"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// MigrationsDir is the absolute path of backend/migrations.
func MigrationsDir() string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "..", "..", "migrations")
}

// NewURL creates an empty database on the server named by POSTGRES_URL, drops
// it when the test ends, and returns its URL. The test is skipped when
// POSTGRES_URL is not set; CI always sets it.
func NewURL(t testing.TB) string {
	t.Helper()
	base := os.Getenv("POSTGRES_URL")
	if base == "" {
		t.Skip("POSTGRES_URL not set; skipping database integration test")
	}
	parsed, err := url.Parse(base)
	if err != nil {
		t.Fatalf("parse POSTGRES_URL: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	admin, err := db.Open(ctx, base, 1, 1, time.Minute)
	if err != nil {
		t.Fatalf("connect to POSTGRES_URL: %v", err)
	}
	name := "tanyai_it_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.ExecContext(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatalf("create test database: %v", err)
	}
	t.Cleanup(func() {
		_, _ = admin.Exec("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)")
		_ = admin.Close()
	})

	parsed.Path = "/" + name
	return parsed.String()
}

// New returns a connection to a fresh database with every migration applied.
func New(t testing.TB) *sqlx.DB {
	t.Helper()
	dsn := NewURL(t)
	if err := db.RunMigrations(MigrationsDir(), dsn); err != nil {
		t.Fatalf("run migrations: %v", err)
	}
	database, err := db.Open(context.Background(), dsn, 5, 5, time.Minute)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return database
}

// Context returns a context that acts for the default tenant.
func Context(t testing.TB) context.Context {
	return tenant.With(t.Context(), tenant.Default)
}

// Tenant makes requests in a test act for the default tenant, like the middleware
// that a real server has in front of its handlers.
func Tenant() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Request = c.Request.WithContext(tenant.With(c.Request.Context(), tenant.Default))
	}
}
