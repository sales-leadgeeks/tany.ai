package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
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
	defaultRefreshCookie        = "__Host-refresh"
	defaultLoginPerMin          = 5
	defaultLoginBurst           = 10
	defaultStorageDriver        = string(StorageDriverSupabase)
	defaultUploadMaxMB          = 5
	defaultUploadRatePerMin     = 10
	defaultUploadRateBurst      = 10
	defaultKBCacheTTLSeconds    = 60
	defaultKnowledgeRatePer5Min = 30
	defaultChatRatePer5Min      = 30
	// A visitor rarely needs more; several people can share one address.
	defaultChatVisitorRatePer5Min = 20
	defaultMaxConcurrentChats     = 50
	// Container platforms usually kill a process 30 seconds after asking it to stop.
	defaultShutdownTimeout    = 20 * time.Second
	defaultAIModel            = "gemini-1.5-pro"
	defaultAnalyticsRetention = 90
	defaultChatRetention      = 90
	defaultLeadRetention      = 365
	minJWTSecretLength        = 32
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

// Values of RATE_LIMIT_STORE.
const (
	RateLimitStoreMemory   = "memory"
	RateLimitStorePostgres = "postgres"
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
	AppEnv            string
	JWTSecret         string
	AccessTokenTTL    time.Duration
	RefreshTokenTTL   time.Duration
	RefreshCookieName string
	Limits            RateLimits
	// RateLimitStore is where the counters live: "memory" or "postgres".
	RateLimitStore string
	// FrontendOrigins are the browser origins that may call the API.
	FrontendOrigins []string
	// TrustedProxies are the networks whose X-Forwarded-For header is believed.
	TrustedProxies []string
	// ShutdownTimeout is how long requests and jobs in progress may continue
	// after the server was told to stop.
	ShutdownTimeout time.Duration
	// MaxConcurrentChats bounds the answers being generated at one time.
	MaxConcurrentChats     int
	Storage                StorageConfig
	Upload                 UploadConfig
	KnowledgeCacheTTL      time.Duration
	ChatModel              string
	AIProvider             string
	GoogleGenAIKey         string
	LeapcellAPIKey         string
	LeapcellProjectID      string
	LeapcellTableID        string
	External               ExternalConfig
	EnableAnalytics        bool
	AnalyticsRetentionDays int
	ChatRetentionDays      int
	LeadRetentionDays      int
	EnablePersonalization  bool
	EmbeddingProvider      string
	EmbeddingModel         string
	EmbeddingDimension     int
	EmbeddingCacheTTL      time.Duration
	PersonalizationWeight  float64
}

// RateLimits lists the rules for each kind of request, per client address
// unless noted otherwise.
type RateLimits struct {
	// Login counts per account and address.
	Login     ratelimit.Rule
	Upload    ratelimit.Rule
	Knowledge ratelimit.Rule
	Chat      ratelimit.Rule
	// ChatVisitor counts per visitor token.
	ChatVisitor ratelimit.Rule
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

// LoadExternalSync reads what the external-sync command needs. Storage, sign-in
// and AI settings are irrelevant to it.
func LoadExternalSync() (DatabaseConfig, ExternalConfig, error) {
	database, err := LoadDatabase()
	if err != nil {
		return DatabaseConfig{}, ExternalConfig{}, err
	}
	env := &envReader{}
	external := readExternal(env)
	return database, external, env.err
}

func readExternal(env *envReader) ExternalConfig {
	cfg := ExternalConfig{
		HTTPTimeout:     defaultExternalHTTPTimeoutMS * time.Millisecond,
		DomainAllowlist: append([]string{}, defaultExternalAllowlist...),
		RateLimitRPM:    defaultExternalRateLimitRPM,
		SourcesDefault:  defaultExternalSources(),
	}
	env.units("HTTP_TIMEOUT_MS", time.Millisecond, &cfg.HTTPTimeout)
	env.positiveInt("EXTERNAL_RATE_LIMIT_RPM", &cfg.RateLimitRPM)
	env.list("EXTERNAL_DOMAIN_ALLOWLIST", &cfg.DomainAllowlist)
	parse(env, "EXTERNAL_SOURCES_DEFAULT", &cfg.SourcesDefault, func(raw string) ([]ExternalSourceSeed, error) {
		var seeds []ExternalSourceSeed
		if err := json.Unmarshal([]byte(raw), &seeds); err != nil {
			return nil, err
		}
		if len(seeds) == 0 {
			return defaultExternalSources(), nil
		}
		return seeds, nil
	})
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
		DatabaseConfig:     database,
		AppEnv:             getEnv("APP_ENV", defaultAppEnv),
		JWTSecret:          os.Getenv("JWT_SECRET"),
		AccessTokenTTL:     defaultAccessTTLMin * time.Minute,
		RefreshTokenTTL:    defaultRefreshTTLDays * 24 * time.Hour,
		RefreshCookieName:  getEnv("REFRESH_COOKIE_NAME", defaultRefreshCookie),
		RateLimitStore:     strings.ToLower(getEnv("RATE_LIMIT_STORE", RateLimitStoreMemory)),
		MaxConcurrentChats: defaultMaxConcurrentChats,
		ShutdownTimeout:    defaultShutdownTimeout,
		Storage: StorageConfig{
			Driver: StorageDriver(strings.ToLower(getEnv("STORAGE_DRIVER", defaultStorageDriver))),
		},
		Upload: UploadConfig{
			AllowedMIME: append([]string{}, defaultAllowedMIMEs...),
		},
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
		External:               readExternal(env),
		EmbeddingProvider:      strings.ToLower(getEnv("EMBEDDING_PROVIDER", defaultEmbeddingProvider)),
		EmbeddingModel:         getEnv("EMBEDDING_MODEL", defaultEmbeddingModel),
		EmbeddingDimension:     defaultEmbeddingDimension,
		EmbeddingCacheTTL:      defaultEmbeddingCacheTTL,
		PersonalizationWeight:  defaultPersonalizationWeight,
	}
	if len(cfg.JWTSecret) < minJWTSecretLength {
		return Config{}, errors.New("JWT_SECRET must be at least 32 characters")
	}
	if cfg.AppEnv == "production" && cfg.JWTSecret == exampleJWTSecret {
		return Config{}, errors.New("JWT_SECRET is the public example value; generate one with: openssl rand -hex 32")
	}

	env.duration("SHUTDOWN_TIMEOUT", &cfg.ShutdownTimeout)
	env.units("ACCESS_TOKEN_TTL_MIN", time.Minute, &cfg.AccessTokenTTL)
	env.units("REFRESH_TOKEN_TTL_DAY", 24*time.Hour, &cfg.RefreshTokenTTL)
	cfg.Limits.Login = readLimit(env, "LOGIN_RATE_LIMIT", "PER_MIN", time.Minute, defaultLoginPerMin, defaultLoginBurst)

	if cfg.RateLimitStore != RateLimitStoreMemory && cfg.RateLimitStore != RateLimitStorePostgres {
		return Config{}, fmt.Errorf("RATE_LIMIT_STORE must be memory or postgres, got %q", cfg.RateLimitStore)
	}
	if err := readNetwork(env, &cfg); err != nil {
		return Config{}, err
	}

	uploadMaxMB := defaultUploadMaxMB
	env.positiveInt("UPLOAD_MAX_MB", &uploadMaxMB)
	cfg.Upload.MaxBytes = int64(uploadMaxMB) * 1024 * 1024
	env.list("UPLOAD_ALLOWED_MIME", &cfg.Upload.AllowedMIME)
	for i, mime := range cfg.Upload.AllowedMIME {
		cfg.Upload.AllowedMIME[i] = strings.ToLower(mime)
	}
	env.boolean("ALLOW_SVG", &cfg.Upload.AllowSVG)
	cfg.Limits.Upload = readLimit(env, "UPLOAD_RATE_LIMIT", "PER_MIN", time.Minute, defaultUploadRatePerMin, defaultUploadRateBurst)

	env.units("KB_CACHE_TTL_SECONDS", time.Second, &cfg.KnowledgeCacheTTL)
	cfg.Limits.Knowledge = readLimit(env, "KB_RATE_LIMIT", "PER_5MIN", 5*time.Minute, defaultKnowledgeRatePer5Min, 0)
	cfg.Limits.Chat = readLimit(env, "CHAT_RATE_LIMIT", "PER_5MIN", 5*time.Minute, defaultChatRatePer5Min, 0)
	cfg.Limits.ChatVisitor = readLimit(env, "CHAT_VISITOR_RATE_LIMIT", "PER_5MIN", 5*time.Minute, defaultChatVisitorRatePer5Min, 0)
	env.positiveInt("CHAT_MAX_CONCURRENT", &cfg.MaxConcurrentChats)

	env.boolean("ENABLE_ANALYTICS", &cfg.EnableAnalytics)
	env.nonNegativeInt("ANALYTICS_RETENTION_DAYS", &cfg.AnalyticsRetentionDays)
	env.nonNegativeInt("CHAT_RETENTION_DAYS", &cfg.ChatRetentionDays)
	env.nonNegativeInt("LEAD_RETENTION_DAYS", &cfg.LeadRetentionDays)

	env.boolean("ENABLE_PERSONALIZATION", &cfg.EnablePersonalization)
	env.positiveInt("EMBEDDING_DIM", &cfg.EmbeddingDimension)
	env.duration("EMBEDDING_CACHE_TTL", &cfg.EmbeddingCacheTTL)
	env.fraction("PERSONALIZATION_WEIGHT", &cfg.PersonalizationWeight)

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

// readLimit reads <prefix>_<period name> and <prefix>_BURST. Without a default
// the burst is the whole amount for one period.
func readLimit(env *envReader, prefix, periodName string, period time.Duration, requests, burst int) ratelimit.Rule {
	env.positiveInt(prefix+"_"+periodName, &requests)
	if burst == 0 {
		burst = requests
	}
	env.positiveInt(prefix+"_BURST", &burst)
	return ratelimit.Per(strings.ToLower(prefix), requests, period, burst)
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
