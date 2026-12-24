package config

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
)

func TestValidateEmbeddingConfig(t *testing.T) {
	require.NoError(t, ValidateEmbeddingConfig("openai", "text-embedding-3-large", 1536))
	require.NoError(t, ValidateEmbeddingConfig("openai", "text-embedding-3-small", 1536))
	require.Error(t, ValidateEmbeddingConfig("openai", "text-embedding-3-large", 3072))
	require.Error(t, ValidateEmbeddingConfig("openai", "text-embedding-ada-002", 1536))
	require.Error(t, ValidateEmbeddingConfig("openai", "", 1536))
}

// setEnv clears the process environment and applies only the given values.
func setEnv(t *testing.T, values map[string]string) {
	t.Helper()
	for _, entry := range os.Environ() {
		key, _, _ := strings.Cut(entry, "=")
		t.Setenv(key, "")
	}
	for key, value := range values {
		t.Setenv(key, value)
	}
}

func validEnv(overrides map[string]string) map[string]string {
	values := map[string]string{
		"POSTGRES_URL":          "postgres://localhost/tanyai",
		"JWT_SECRET":            strings.Repeat("s", 32),
		"SUPABASE_URL":          "https://project.supabase.co/",
		"SUPABASE_BUCKET":       "assets",
		"SUPABASE_SERVICE_ROLE": "role",
	}
	for key, value := range overrides {
		values[key] = value
	}
	return values
}

func TestLoadDefaults(t *testing.T) {
	setEnv(t, validEnv(nil))
	cfg, err := Load()
	require.NoError(t, err)

	require.Equal(t, 10, cfg.DBMaxOpenConns)
	require.Equal(t, 15*time.Minute, cfg.AccessTokenTTL)
	require.Equal(t, 7*24*time.Hour, cfg.RefreshTokenTTL)
	require.Equal(t, int64(5<<20), cfg.Upload.MaxBytes)
	require.False(t, cfg.Upload.AllowSVG)
	require.Equal(t, ratelimit.Rule{Name: "chat_rate_limit", Interval: 10 * time.Second, Burst: 30}, cfg.Limits.Chat)
	require.Equal(t, 8*time.Second, cfg.External.HTTPTimeout)
	require.Equal(t, "noahis.me", cfg.External.SourcesDefault[0].Name)
	require.Equal(t, "https://project.supabase.co/storage/v1/object/public/assets", cfg.Storage.Supabase.PublicURL)
	require.False(t, cfg.EnableAnalytics)
}

func TestLoadOverrides(t *testing.T) {
	setEnv(t, validEnv(map[string]string{
		"DB_MAX_OPEN_CONNS":         "20",
		"DB_CONN_MAX_LIFETIME":      "30m",
		"ACCESS_TOKEN_TTL_MIN":      "5",
		"REFRESH_TOKEN_TTL_DAY":     "3",
		"UPLOAD_MAX_MB":             "2",
		"UPLOAD_ALLOWED_MIME":       "IMAGE/PNG, image/webp",
		"CHAT_RATE_LIMIT_PER_5MIN":  "12",
		"KB_RATE_LIMIT_PER_5MIN":    "50",
		"KB_RATE_LIMIT_BURST":       "7",
		"KB_CACHE_TTL_SECONDS":      "15",
		"HTTP_TIMEOUT_MS":           "1500",
		"PERSONALIZATION_WEIGHT":    "7",
		"ENABLE_ANALYTICS":          "true",
		"GEMINI_MODEL":              "gemini-a",
		"AI_MODEL":                  "gemini-b",
		"EXTERNAL_DOMAIN_ALLOWLIST": "a.example, b.example",
		"EXTERNAL_SOURCES_DEFAULT":  `[{"name":"A","base_url":"https://a.example","enabled":true}]`,
		"LEAPCELL_API_KEY":          "leapcell",
		"STORAGE_DRIVER":            "S3",
		"S3_REGION":                 "ap-southeast-1",
		"S3_BUCKET":                 "assets",
		"AWS_ACCESS_KEY_ID":         "id",
		"AWS_SECRET_ACCESS_KEY":     "secret",
		"S3_FORCE_PATH_STYLE":       "true",
	}))
	cfg, err := Load()
	require.NoError(t, err)

	require.Equal(t, 20, cfg.DBMaxOpenConns)
	require.Equal(t, 30*time.Minute, cfg.DBConnMaxLifetime)
	require.Equal(t, 5*time.Minute, cfg.AccessTokenTTL)
	require.Equal(t, 72*time.Hour, cfg.RefreshTokenTTL)
	require.Equal(t, int64(2<<20), cfg.Upload.MaxBytes)
	require.Equal(t, []string{"image/png", "image/webp"}, cfg.Upload.AllowedMIME)
	require.Equal(t, ratelimit.Rule{Name: "chat_rate_limit", Interval: 25 * time.Second, Burst: 12}, cfg.Limits.Chat, "burst follows the window by default")
	require.Equal(t, ratelimit.Rule{Name: "kb_rate_limit", Interval: 6 * time.Second, Burst: 7}, cfg.Limits.Knowledge)
	require.Equal(t, 15*time.Second, cfg.KnowledgeCacheTTL)
	require.Equal(t, 1500*time.Millisecond, cfg.External.HTTPTimeout)
	require.Equal(t, 1.0, cfg.PersonalizationWeight, "weight is clamped")
	require.True(t, cfg.EnableAnalytics)
	require.Equal(t, "gemini-b", cfg.ChatModel, "AI_MODEL wins over GEMINI_MODEL")
	require.Equal(t, []string{"a.example", "b.example"}, cfg.External.DomainAllowlist)
	require.Equal(t, "A", cfg.External.SourcesDefault[0].Name)
	require.Equal(t, "leapcell", cfg.LeapcellAPIKey)
	require.Equal(t, StorageDriverS3, cfg.Storage.Driver)
	require.True(t, cfg.Storage.S3.ForcePathStyle)
}

func TestLoadRejectsInvalidValues(t *testing.T) {
	cases := map[string]string{
		"POSTGRES_URL":             "",
		"JWT_SECRET":               "short",
		"DB_MAX_OPEN_CONNS":        "many",
		"DB_CONN_MAX_LIFETIME":     "soon",
		"ACCESS_TOKEN_TTL_MIN":     "0",
		"ENABLE_ANALYTICS":         "perhaps",
		"UPLOAD_MAX_MB":            "-1",
		"UPLOAD_ALLOWED_MIME":      " , ",
		"EMBEDDING_DIM":            "3072",
		"PERSONALIZATION_WEIGHT":   "heavy",
		"EXTERNAL_SOURCES_DEFAULT": "{",
		"STORAGE_DRIVER":           "ftp",
		"SUPABASE_URL":             "",
	}
	for key, value := range cases {
		t.Run(key, func(t *testing.T) {
			setEnv(t, validEnv(map[string]string{key: value}))
			_, err := Load()
			require.Error(t, err)
			require.Contains(t, strings.ToUpper(err.Error()), strings.Split(key, "_")[0])
		})
	}
}

func TestLoadDatabaseNeedsOnlyPostgres(t *testing.T) {
	setEnv(t, map[string]string{"POSTGRES_URL": "postgres://localhost/tanyai"})
	cfg, err := LoadDatabase()
	require.NoError(t, err)
	require.Equal(t, "postgres://localhost/tanyai", cfg.PostgresURL)
}

func TestLoadRefusesTheExampleSecretInProduction(t *testing.T) {
	example, err := os.ReadFile("../../.env.example")
	require.NoError(t, err)
	require.Contains(t, string(example), "JWT_SECRET="+exampleJWTSecret+"\n")

	setEnv(t, validEnv(map[string]string{"JWT_SECRET": exampleJWTSecret}))
	_, err = Load()
	require.NoError(t, err)

	t.Setenv("APP_ENV", "production")
	_, err = Load()
	require.ErrorContains(t, err, "example")
}
