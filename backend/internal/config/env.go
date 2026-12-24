package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

var (
	errNotPositive = errors.New("must be greater than zero")
	errNegative    = errors.New("must not be negative")
	errEmptyList   = errors.New("must contain at least one value")
)

const (
	defaultAppEnv               = "local"
	defaultMaxOpenConns         = 10
	defaultMaxIdleConns         = 5
	defaultConnMaxLifetime      = time.Hour
	defaultAccessTTLMin         = 15
	defaultRefreshTTLDays       = 7
	defaultRefreshCookie        = "__Host_refresh"
	defaultLoginPerMin          = 5
	defaultLoginBurst           = 10
	defaultStorageDriver        = string(StorageDriverSupabase)
	defaultUploadMaxMB          = 5
	defaultUploadRatePerMin     = 10
	defaultUploadRateBurst      = 10
	defaultKBCacheTTLSeconds    = 60
	defaultKnowledgeRatePer5Min = 30
	defaultChatRatePer5Min      = 30
	defaultAIModel              = "gemini-1.5-pro"
	defaultAnalyticsRetention   = 90
	defaultChatRetention        = 90
	defaultLeadRetention        = 365
	minJWTSecretLength          = 32
	// exampleJWTSecret is published in .env.example, so production refuses it.
	exampleJWTSecret             = "local-development-secret-replace-before-deploying"
	defaultExternalHTTPTimeoutMS = 8000
	defaultExternalRateLimitRPM  = 30
	defaultEmbeddingDimension    = 1536
	defaultEmbeddingCacheTTL     = 24 * time.Hour
	defaultEmbeddingProvider     = "openai"
	defaultEmbeddingModel        = "text-embedding-3-large"
	defaultPersonalizationWeight = 0.65
)

// ValidateEmbeddingConfig verifies the model/dimension contract shared by the
// embedding provider and the current pgvector schema. The schema is fixed at
// 1536 dimensions, so every provider request must explicitly produce that
// length.
func ValidateEmbeddingConfig(provider, model string, dimension int) error {
	provider = strings.ToLower(strings.TrimSpace(provider))
	model = strings.TrimSpace(model)
	if model == "" {
		return errors.New("EMBEDDING_MODEL is required")
	}
	if dimension != defaultEmbeddingDimension {
		return fmt.Errorf("embedding dimension must be %d for the configured vector schema, got %d", defaultEmbeddingDimension, dimension)
	}
	if provider == "" {
		return errors.New("EMBEDDING_PROVIDER is required")
	}
	if provider == "openai" {
		switch strings.ToLower(model) {
		case "text-embedding-3-small", "text-embedding-3-large":
			// Both v3 models support requesting the configured 1536-vector
			// representation explicitly.
		default:
			return fmt.Errorf("unsupported OpenAI embedding model %q; use text-embedding-3-small or text-embedding-3-large", model)
		}
	}
	return nil
}

var defaultAllowedMIMEs = []string{
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/svg+xml",
}

var defaultExternalAllowlist = []string{"noahis.me", "www.noahis.me", "noahisme.vercel.app"}

// Config contains runtime configuration loaded from environment variables.
type Config struct {
	DatabaseConfig
	AppEnv                   string
	JWTSecret                string
	AccessTokenTTL           time.Duration
	RefreshTokenTTL          time.Duration
	RefreshCookieName        string
	LoginRateLimitPerMin     int
	LoginRateLimitBurst      int
	Storage                  StorageConfig
	Upload                   UploadConfig
	UploadRateLimitPerMin    int
	UploadRateLimitBurst     int
	KnowledgeCacheTTL        time.Duration
	KnowledgeRateLimitPerMin int
	KnowledgeRateLimitBurst  int
	ChatRateLimitPerMin      int
	ChatRateLimitBurst       int
	ChatModel                string
	AIProvider               string
	GoogleGenAIKey           string
	LeapcellAPIKey           string
	LeapcellProjectID        string
	LeapcellTableID          string
	External                 ExternalConfig
	EnableAnalytics          bool
	AnalyticsRetentionDays   int
	ChatRetentionDays        int
	LeadRetentionDays        int
	EnablePersonalization    bool
	EmbeddingProvider        string
	EmbeddingModel           string
	EmbeddingDimension       int
	EmbeddingCacheTTL        time.Duration
	PersonalizationWeight    float64
}

// StorageDriver enumerates supported object storage providers.
type StorageDriver string

const (
	StorageDriverSupabase StorageDriver = "supabase"
	StorageDriverS3       StorageDriver = "s3"
)

// StorageConfig captures configuration for object storage integrations.
type StorageConfig struct {
	Driver   StorageDriver
	Supabase SupabaseConfig
	S3       S3Config
}

// SupabaseConfig stores Supabase storage settings.
type SupabaseConfig struct {
	URL         string
	Bucket      string
	ServiceRole string
	PublicURL   string
}

// S3Config stores AWS S3 compatible settings.
type S3Config struct {
	Region          string
	Bucket          string
	Endpoint        string
	PublicBaseURL   string
	AccessKeyID     string
	SecretAccessKey string
	ForcePathStyle  bool
}

// UploadConfig defines upload validation rules.
type UploadConfig struct {
	MaxBytes    int64
	AllowedMIME []string
	AllowSVG    bool
}

// DatabaseConfig holds the settings needed to connect to PostgreSQL.
type DatabaseConfig struct {
	PostgresURL       string
	DBMaxOpenConns    int
	DBMaxIdleConns    int
	DBConnMaxLifetime time.Duration
}

// LoadDatabase reads only the database settings, for tools such as migrate and
// seed that must run before storage or AI credentials exist.
func LoadDatabase() (DatabaseConfig, error) {
	env := &envReader{}
	cfg := readDatabase(env)
	if env.err != nil {
		return DatabaseConfig{}, env.err
	}
	if cfg.PostgresURL == "" {
		return DatabaseConfig{}, errors.New("POSTGRES_URL is required")
	}
	return cfg, nil
}

func readDatabase(env *envReader) DatabaseConfig {
	cfg := DatabaseConfig{
		PostgresURL:       strings.TrimSpace(os.Getenv("POSTGRES_URL")),
		DBMaxOpenConns:    defaultMaxOpenConns,
		DBMaxIdleConns:    defaultMaxIdleConns,
		DBConnMaxLifetime: defaultConnMaxLifetime,
	}
	env.integer("DB_MAX_OPEN_CONNS", &cfg.DBMaxOpenConns)
	env.integer("DB_MAX_IDLE_CONNS", &cfg.DBMaxIdleConns)
	env.duration("DB_CONN_MAX_LIFETIME", &cfg.DBConnMaxLifetime)
	return cfg
}

// Load reads configuration values from the process environment.
func Load() (Config, error) {
	database, err := LoadDatabase()
	if err != nil {
		return Config{}, err
	}

	env := &envReader{}
	cfg := Config{
		DatabaseConfig:       database,
		AppEnv:               getEnv("APP_ENV", defaultAppEnv),
		JWTSecret:            os.Getenv("JWT_SECRET"),
		AccessTokenTTL:       defaultAccessTTLMin * time.Minute,
		RefreshTokenTTL:      defaultRefreshTTLDays * 24 * time.Hour,
		RefreshCookieName:    getEnv("REFRESH_COOKIE_NAME", defaultRefreshCookie),
		LoginRateLimitPerMin: defaultLoginPerMin,
		LoginRateLimitBurst:  defaultLoginBurst,
		Storage: StorageConfig{
			Driver: StorageDriver(strings.ToLower(getEnv("STORAGE_DRIVER", defaultStorageDriver))),
		},
		Upload: UploadConfig{
			AllowedMIME: append([]string{}, defaultAllowedMIMEs...),
		},
		UploadRateLimitPerMin:  defaultUploadRatePerMin,
		UploadRateLimitBurst:   defaultUploadRateBurst,
		KnowledgeCacheTTL:      defaultKBCacheTTLSeconds * time.Second,
		ChatModel:              getEnv("AI_MODEL", getEnv("GEMINI_MODEL", defaultAIModel)),
		AIProvider:             strings.ToLower(getEnv("AI_PROVIDER", "mock")),
		GoogleGenAIKey:         strings.TrimSpace(os.Getenv("GOOGLE_GENAI_API_KEY")),
		LeapcellAPIKey:         strings.TrimSpace(os.Getenv("LEAPCELL_API_KEY")),
		LeapcellProjectID:      strings.TrimSpace(os.Getenv("LEAPCELL_PROJECT_ID")),
		LeapcellTableID:        strings.TrimSpace(os.Getenv("LEAPCELL_TABLE_ID")),
		AnalyticsRetentionDays: defaultAnalyticsRetention,
		ChatRetentionDays:      defaultChatRetention,
		LeadRetentionDays:      defaultLeadRetention,
		External: ExternalConfig{
			HTTPTimeout:     defaultExternalHTTPTimeoutMS * time.Millisecond,
			DomainAllowlist: append([]string{}, defaultExternalAllowlist...),
			RateLimitRPM:    defaultExternalRateLimitRPM,
			SourcesDefault:  defaultExternalSources(),
		},
		EmbeddingProvider:     strings.ToLower(getEnv("EMBEDDING_PROVIDER", defaultEmbeddingProvider)),
		EmbeddingModel:        getEnv("EMBEDDING_MODEL", defaultEmbeddingModel),
		EmbeddingDimension:    defaultEmbeddingDimension,
		EmbeddingCacheTTL:     defaultEmbeddingCacheTTL,
		PersonalizationWeight: defaultPersonalizationWeight,
	}
	if len(cfg.JWTSecret) < minJWTSecretLength {
		return Config{}, errors.New("JWT_SECRET must be at least 32 characters")
	}
	if cfg.AppEnv == "production" && cfg.JWTSecret == exampleJWTSecret {
		return Config{}, errors.New("JWT_SECRET is the public example value; generate one with: openssl rand -hex 32")
	}

	env.units("ACCESS_TOKEN_TTL_MIN", time.Minute, &cfg.AccessTokenTTL)
	env.units("REFRESH_TOKEN_TTL_DAY", 24*time.Hour, &cfg.RefreshTokenTTL)
	env.positiveInt("LOGIN_RATE_LIMIT_PER_MIN", &cfg.LoginRateLimitPerMin)
	env.positiveInt("LOGIN_RATE_LIMIT_BURST", &cfg.LoginRateLimitBurst)

	uploadMaxMB := defaultUploadMaxMB
	env.positiveInt("UPLOAD_MAX_MB", &uploadMaxMB)
	cfg.Upload.MaxBytes = int64(uploadMaxMB) * 1024 * 1024
	env.list("UPLOAD_ALLOWED_MIME", &cfg.Upload.AllowedMIME)
	for i, mime := range cfg.Upload.AllowedMIME {
		cfg.Upload.AllowedMIME[i] = strings.ToLower(mime)
	}
	env.boolean("ALLOW_SVG", &cfg.Upload.AllowSVG)
	env.positiveInt("UPLOAD_RATE_LIMIT_PER_MIN", &cfg.UploadRateLimitPerMin)
	env.positiveInt("UPLOAD_RATE_LIMIT_BURST", &cfg.UploadRateLimitBurst)

	env.units("KB_CACHE_TTL_SECONDS", time.Second, &cfg.KnowledgeCacheTTL)
	cfg.KnowledgeRateLimitPerMin, cfg.KnowledgeRateLimitBurst = readWindowLimit(env, "KB", defaultKnowledgeRatePer5Min)
	cfg.ChatRateLimitPerMin, cfg.ChatRateLimitBurst = readWindowLimit(env, "CHAT", defaultChatRatePer5Min)

	env.boolean("ENABLE_ANALYTICS", &cfg.EnableAnalytics)
	env.nonNegativeInt("ANALYTICS_RETENTION_DAYS", &cfg.AnalyticsRetentionDays)
	env.nonNegativeInt("CHAT_RETENTION_DAYS", &cfg.ChatRetentionDays)
	env.nonNegativeInt("LEAD_RETENTION_DAYS", &cfg.LeadRetentionDays)

	env.boolean("ENABLE_PERSONALIZATION", &cfg.EnablePersonalization)
	env.positiveInt("EMBEDDING_DIM", &cfg.EmbeddingDimension)
	env.duration("EMBEDDING_CACHE_TTL", &cfg.EmbeddingCacheTTL)
	env.fraction("PERSONALIZATION_WEIGHT", &cfg.PersonalizationWeight)

	env.units("HTTP_TIMEOUT_MS", time.Millisecond, &cfg.External.HTTPTimeout)
	env.positiveInt("EXTERNAL_RATE_LIMIT_RPM", &cfg.External.RateLimitRPM)
	env.list("EXTERNAL_DOMAIN_ALLOWLIST", &cfg.External.DomainAllowlist)
	parse(env, "EXTERNAL_SOURCES_DEFAULT", &cfg.External.SourcesDefault, func(raw string) ([]ExternalSourceSeed, error) {
		var seeds []ExternalSourceSeed
		if err := json.Unmarshal([]byte(raw), &seeds); err != nil {
			return nil, err
		}
		if len(seeds) == 0 {
			return defaultExternalSources(), nil
		}
		return seeds, nil
	})
	if env.err != nil {
		return Config{}, env.err
	}

	if err := ValidateEmbeddingConfig(cfg.EmbeddingProvider, cfg.EmbeddingModel, cfg.EmbeddingDimension); err != nil {
		return Config{}, err
	}
	if err := populateStorageConfig(&cfg); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

// readWindowLimit reads <prefix>_RATE_LIMIT_PER_5MIN and <prefix>_RATE_LIMIT_BURST.
// The burst defaults to the window size.
func readWindowLimit(env *envReader, prefix string, per5Min int) (perMinute, burst int) {
	env.positiveInt(prefix+"_RATE_LIMIT_PER_5MIN", &per5Min)
	burst = per5Min
	env.positiveInt(prefix+"_RATE_LIMIT_BURST", &burst)
	return perMinuteFromWindow(per5Min), burst
}

func perMinuteFromWindow(per5min int) int {
	if per5min <= 0 {
		return 1
	}
	perMinute := per5min / 5
	if per5min%5 != 0 {
		perMinute++
	}
	if perMinute <= 0 {
		perMinute = 1
	}
	return perMinute
}

func populateStorageConfig(cfg *Config) error {
	switch cfg.Storage.Driver {
	case StorageDriverSupabase:
		supabaseURL := strings.TrimSpace(os.Getenv("SUPABASE_URL"))
		if supabaseURL == "" {
			return errors.New("SUPABASE_URL is required when STORAGE_DRIVER=supabase")
		}
		bucket := strings.TrimSpace(os.Getenv("SUPABASE_BUCKET"))
		if bucket == "" {
			return errors.New("SUPABASE_BUCKET is required when STORAGE_DRIVER=supabase")
		}
		serviceRole := strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE"))
		if serviceRole == "" {
			return errors.New("SUPABASE_SERVICE_ROLE is required when STORAGE_DRIVER=supabase")
		}

		publicURL := strings.TrimSpace(os.Getenv("SUPABASE_PUBLIC_URL"))
		if publicURL == "" {
			publicURL = strings.TrimSuffix(supabaseURL, "/") + "/storage/v1/object/public/" + bucket
		}

		cfg.Storage.Supabase = SupabaseConfig{
			URL:         strings.TrimSuffix(supabaseURL, "/"),
			Bucket:      bucket,
			ServiceRole: serviceRole,
			PublicURL:   strings.TrimSuffix(publicURL, "/"),
		}
	case StorageDriverS3:
		region := strings.TrimSpace(os.Getenv("S3_REGION"))
		if region == "" {
			return errors.New("S3_REGION is required when STORAGE_DRIVER=s3")
		}
		bucket := strings.TrimSpace(os.Getenv("S3_BUCKET"))
		if bucket == "" {
			return errors.New("S3_BUCKET is required when STORAGE_DRIVER=s3")
		}
		accessKey := strings.TrimSpace(os.Getenv("AWS_ACCESS_KEY_ID"))
		if accessKey == "" {
			return errors.New("AWS_ACCESS_KEY_ID is required when STORAGE_DRIVER=s3")
		}
		secretKey := strings.TrimSpace(os.Getenv("AWS_SECRET_ACCESS_KEY"))
		if secretKey == "" {
			return errors.New("AWS_SECRET_ACCESS_KEY is required when STORAGE_DRIVER=s3")
		}

		endpoint := strings.TrimSpace(os.Getenv("S3_ENDPOINT"))
		publicBase := strings.TrimSpace(os.Getenv("S3_PUBLIC_BASE_URL"))
		forcePathStyle := false
		if v := os.Getenv("S3_FORCE_PATH_STYLE"); v != "" {
			parsed, err := strconv.ParseBool(v)
			if err != nil {
				return fmt.Errorf("invalid S3_FORCE_PATH_STYLE: %w", err)
			}
			forcePathStyle = parsed
		}

		cfg.Storage.S3 = S3Config{
			Region:          region,
			Bucket:          bucket,
			Endpoint:        endpoint,
			PublicBaseURL:   strings.TrimSuffix(publicBase, "/"),
			AccessKeyID:     accessKey,
			SecretAccessKey: secretKey,
			ForcePathStyle:  forcePathStyle,
		}
	default:
		return fmt.Errorf("unsupported STORAGE_DRIVER: %s", cfg.Storage.Driver)
	}

	return nil
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

// ExternalConfig holds configuration for ingesting external knowledge sources.
type ExternalConfig struct {
	SourcesDefault  []ExternalSourceSeed
	HTTPTimeout     time.Duration
	DomainAllowlist []string
	RateLimitRPM    int
}

// ExternalSourceSeed represents default source definitions from configuration.
type ExternalSourceSeed struct {
	Name       string `json:"name"`
	BaseURL    string `json:"base_url"`
	SourceType string `json:"type"`
	Enabled    bool   `json:"enabled"`
}

func defaultExternalSources() []ExternalSourceSeed {
	return []ExternalSourceSeed{
		{
			Name:       "noahis.me",
			BaseURL:    "https://www.noahis.me",
			SourceType: "auto",
			Enabled:    true,
		},
	}
}

func splitAndTrim(value string) []string {
	parts := strings.Split(value, ",")
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}
