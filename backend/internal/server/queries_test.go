package server

import (
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace/noop"
)

// A route that runs a query per row is fast in every test and slow for every owner
// who has used the site for a year. The number of queries must not grow with the data.
func TestNoRouteRunsAQueryPerRow(t *testing.T) {
	in := newInstallation(t)
	spans := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(spans))
	otel.SetTracerProvider(provider)
	t.Cleanup(func() { otel.SetTracerProvider(noop.NewTracerProvider()) })

	const main = "https://main.example"
	queries := func() map[string]int {
		counts := map[string]int{}
		for _, route := range in.server.engine.Routes() {
			if route.Method != http.MethodGet || strings.Contains(route.Path, ":") || route.Path == "/metrics" {
				continue
			}
			spans.Reset()
			in.must(http.StatusOK, "GET", route.Path, in.owner, main, "")
			for _, span := range spans.Ended() {
				if strings.HasPrefix(span.Name(), "postgres ") {
					counts[route.Path]++
				}
			}
		}
		return counts
	}

	in.fill(in.owner, main, "First")
	in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", main, "") // fills the cache
	before := queries()
	require.Greater(t, len(before), 15)
	for _, statement := range []string{
		`INSERT INTO skills (name) SELECT 'Skill ' || n FROM generate_series(1, 30) n`,
		`INSERT INTO services (name) SELECT 'Service ' || n FROM generate_series(1, 30) n`,
		`INSERT INTO projects (title) SELECT 'Project ' || n FROM generate_series(1, 30) n`,
		`INSERT INTO leads (name) SELECT 'Lead ' || n FROM generate_series(1, 30) n`,
		`WITH s AS (INSERT INTO chat_sessions (title, owner_hash) SELECT 'Chat ' || n, (SELECT owner_hash FROM chat_sessions LIMIT 1) FROM generate_series(1, 30) n RETURNING id)
			INSERT INTO chat_history (chat_id, user_input, model, prompt, prompt_hash, prompt_length, response_text) SELECT id, 'Q', 'm', '', '', 0, 'A' FROM s`,
		`INSERT INTO analytics_events (event_type) SELECT 'chat' FROM generate_series(1, 30)`,
		`INSERT INTO ai_usage (task, provider, model, status) SELECT 'chat', 'p' || n, 'm', 'ok' FROM generate_series(1, 30) n`,
		`WITH s AS (INSERT INTO external_sources (name, base_url, source_type) SELECT 'S' || n, 'https://s.example/' || n, 'auto' FROM generate_series(1, 10) n RETURNING id)
			INSERT INTO external_items (source_id, kind, title, url, hash) SELECT id, 'post', 'Post', 'https://s.example/post', 'h' FROM s`,
		`INSERT INTO tenants (name) SELECT 'Tenant ' || n FROM generate_series(1, 30) n`,
	} {
		in.db.MustExec(statement)
	}
	in.db.MustExec(`UPDATE tenants SET knowledge_version = knowledge_version + 1`)
	in.must(http.StatusOK, "GET", "/api/v1/knowledge-base", "", main, "")
	require.Equal(t, before, queries())
	for path, count := range before {
		require.LessOrEqual(t, count, 8, path)
	}
}
