package server_test

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/goccy/go-yaml"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/server"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

var ginParam = regexp.MustCompile(`:([A-Za-z]+)`)

func testConfig(t *testing.T) config.Config {
	t.Helper()
	t.Setenv("POSTGRES_URL", "postgres://unused/unused")
	t.Setenv("JWT_SECRET", strings.Repeat("s", 32))
	t.Setenv("STORAGE_DRIVER", "supabase")
	t.Setenv("SUPABASE_URL", "https://project.supabase.co")
	t.Setenv("SUPABASE_BUCKET", "assets")
	t.Setenv("SUPABASE_SERVICE_ROLE", "role")
	cfg, err := config.Load()
	require.NoError(t, err)
	return cfg
}

// TestOpenAPIMatchesRoutes fails when a route is added, removed or renamed
// without updating docs/openapi.yaml, and the other way around.
func TestOpenAPIMatchesRoutes(t *testing.T) {
	database := testdb.New(t)
	srv, err := server.New(database, testConfig(t))
	require.NoError(t, err)

	registered := make([]string, 0)
	for _, route := range srv.Engine().Routes() {
		registered = append(registered, route.Method+" "+ginParam.ReplaceAllString(route.Path, "{$1}"))
	}

	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "docs", "openapi.yaml"))
	require.NoError(t, err)
	var spec struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	require.NoError(t, yaml.Unmarshal(raw, &spec))
	documented := make([]string, 0)
	for path, operations := range spec.Paths {
		for method := range operations {
			switch method {
			case "get", "post", "put", "patch", "delete":
				documented = append(documented, strings.ToUpper(method)+" "+path)
			}
		}
	}

	sort.Strings(registered)
	sort.Strings(documented)
	require.Equal(t, registered, documented, "docs/openapi.yaml and server.go disagree")
}
