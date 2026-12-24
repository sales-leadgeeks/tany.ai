package logging

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/requestid"
)

func TestLogLinesCarryTheRequest(t *testing.T) {
	var out bytes.Buffer
	logger := New(&out, slog.LevelInfo)
	ctx := requestid.WithContext(t.Context(), "req-1")
	logger.With("chat_id", "c1").InfoContext(ctx, "answered", "latency_ms", 12)
	logger.InfoContext(t.Context(), "started")
	logger.DebugContext(ctx, "hidden")

	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	require.Len(t, lines, 2)
	var first, second map[string]any
	require.NoError(t, json.Unmarshal([]byte(lines[0]), &first))
	require.NoError(t, json.Unmarshal([]byte(lines[1]), &second))
	require.Equal(t, "req-1", first["request_id"])
	require.Equal(t, "c1", first["chat_id"])
	require.NotContains(t, second, "request_id")
}

func TestPersonalDataAndSecretsAreMasked(t *testing.T) {
	var out bytes.Buffer
	New(&out, slog.LevelInfo).With("contact", "sari@example.com").Error("lookup of budi.s+x@mail.example.co.id failed",
		"error", errors.New(`postgres://app:s3cret@db.example.com/x: call +62 812-3456-7890 or 081234567890`),
		"header", "Authorization: Bearer abc.def-ghi",
		"jwt", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln",
		"key", "sk-proj-abcdefghijklmnop")
	line := out.String()
	for _, secret := range []string{"sari", "budi", "s3cret", "812", "0812", "abc.def", "eyJ", "abcdefghijklmnop"} {
		require.NotContains(t, line, secret)
	}
	require.Contains(t, line, "db.example.com/x")

	for _, harmless := range []string{
		"2026-12-24T16:05:00Z", "019b0c4e-7f7c-7d3a-9a33-081234567890"[:23], "dial tcp 10.0.0.5:5432: connect: connection refused",
		"SQLSTATE 23505", "/api/admin/services/:id/toggle", "202612240040_ai_platform", "gpt-6-luna",
	} {
		require.Equal(t, harmless, Redact(harmless))
	}
}

// A log line without the context of its request cannot be connected to it.
func TestPackagesLogWithContext(t *testing.T) {
	without := regexp.MustCompile(`\b(slog|logger|log)\.(Debug|Info|Warn|Error|Print|Printf|Println)\(`)
	require.NoError(t, filepath.WalkDir("..", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		// Starting and stopping belong to no request.
		if filepath.Base(path) == "server.go" {
			return nil
		}
		code, err := os.ReadFile(path)
		require.Empty(t, without.FindAllString(string(code), -1), path)
		return err
	}))
}
