package server

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/handlers"
	adminhandlers "github.com/tanydotai/tanyai/backend/internal/handlers/admin"
	authhandlers "github.com/tanydotai/tanyai/backend/internal/handlers/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/retention"
	"github.com/tanydotai/tanyai/backend/internal/services/ingest"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/storage"
)

const defaultPort = "8080"

// Server wraps the Gin engine and exposes helpers for running the HTTP API.
type Server struct {
	engine     *gin.Engine
	httpServer *http.Server
	jobs       *jobs.Manager
	retention  *retention.Service
}

// New constructs an HTTP server with all routes and middleware registered.
func New(database *sqlx.DB, cfg config.Config) (*Server, error) {
	engine := gin.New()
	engine.HandleMethodNotAllowed = true
	engine.NoRoute(func(c *gin.Context) {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "route not found", nil)
	})
	engine.NoMethod(func(c *gin.Context) {
		httpapi.RespondError(c, http.StatusMethodNotAllowed, httpapi.ErrorCodeMethodNotAllowed, "method not allowed", nil)
	})
	// The application is normally reached through an edge proxy, but its CIDRs
	// are deployment-specific. Do not trust client-supplied forwarded IP headers
	// until those CIDRs are explicitly configured at the edge/application.
	if err := engine.SetTrustedProxies(nil); err != nil {
		return nil, err
	}
	engine.Use(middleware.RequestID(), middleware.RequestLogger(), middleware.RecoverWithLog(), middleware.SecurityHeaders(), middleware.CORS())

	aggregator := kb.NewAggregator(database, cfg.KnowledgeCacheTTL)
	analyticsRepo := analytics.NewRepository(database)
	analyticsService := analytics.NewService(analyticsRepo, cfg.EnableAnalytics)
	analyticsHandler := analytics.NewHandler(analyticsService)

	chatHistoryRepo := repos.NewChatHistoryRepository(database)
	sessionRepo := repos.NewSessionRepository(database)
	provider := resolveProvider(cfg)
	embeddingRepo := embedding.NewRepository(database, cfg.EmbeddingDimension)
	embProvider := resolveEmbeddingProvider(cfg)
	personalizer, err := embedding.NewService(context.Background(), embeddingRepo, embProvider, embedding.Options{
		Enabled:       cfg.EnablePersonalization,
		ProviderName:  cfg.EmbeddingProvider,
		Dimension:     cfg.EmbeddingDimension,
		CacheTTL:      cfg.EmbeddingCacheTTL,
		DefaultWeight: cfg.PersonalizationWeight,
	})
	if err != nil {
		return nil, err
	}
	jobManager := jobs.NewManager()
	invalidateKnowledge := func() {
		if err := aggregator.InvalidateContext(context.Background()); err != nil {
			log.Printf("[kb] distributed cache invalidation failed: %v", err)
		}
	}
	embeddingHandler := embedding.NewHandler(personalizer, aggregator, invalidateKnowledge, jobManager)

	chatHandler := handlers.NewChatHandler(handlers.ChatHandlerConfig{
		Knowledge:    aggregator,
		Provider:     provider,
		ProviderName: cfg.AIProvider,
		ModelName:    cfg.ChatModel,
		History:      chatHistoryRepo,
		Sessions:     sessionRepo,
		Analytics:    analyticsService,
		Personalizer: personalizer,
	})
	sessionHandler := handlers.NewSessionHandler(sessionRepo, chatHistoryRepo)
	leadRepo := repos.NewLeadRepository(database)
	leadHandler := handlers.NewLeadHandler(leadRepo, analyticsService)
	visitorsHandler := adminhandlers.NewVisitorsHandler(leadRepo, repos.NewConversationRepository(database))
	healthHandler := handlers.NewHealthHandler(database)

	externalSourceRepo := repos.NewExternalSourceRepository(database)
	externalItemRepo := repos.NewExternalItemRepository(database)
	ingestService := ingest.NewService(cfg.External.HTTPTimeout, cfg.External.RateLimitRPM, cfg.External.DomainAllowlist)

	defaults := make([]models.ExternalSource, 0, len(cfg.External.SourcesDefault))
	for _, seed := range cfg.External.SourcesDefault {
		name := strings.TrimSpace(seed.Name)
		baseURL := strings.TrimSpace(seed.BaseURL)
		if name == "" || baseURL == "" {
			continue
		}
		sourceType := strings.TrimSpace(seed.SourceType)
		if sourceType == "" {
			sourceType = "auto"
		}
		defaults = append(defaults, models.ExternalSource{
			Name:       name,
			BaseURL:    baseURL,
			SourceType: sourceType,
			Enabled:    seed.Enabled,
		})
	}
	if len(defaults) > 0 {
		if err := externalSourceRepo.EnsureDefaults(context.Background(), defaults); err != nil {
			return nil, err
		}
	}

	userRepo := repos.NewUserRepository(database)
	tokenService, err := auth.NewTokenService(cfg.JWTSecret, cfg.AccessTokenTTL, cfg.RefreshTokenTTL)
	if err != nil {
		return nil, err
	}

	profileRepo := repos.NewProfileRepository(database)
	skillsRepo := repos.NewSkillRepository(database)
	servicesRepo := repos.NewServiceRepository(database)
	projectsRepo := repos.NewProjectRepository(database)

	profileHandler := adminhandlers.NewProfileHandler(profileRepo, invalidateKnowledge)
	skillHandler := adminhandlers.NewSkillHandler(skillsRepo, invalidateKnowledge)
	serviceHandler := adminhandlers.NewServiceHandler(servicesRepo, invalidateKnowledge)
	projectHandler := adminhandlers.NewProjectHandler(projectsRepo, invalidateKnowledge)
	externalSourceHandler := adminhandlers.NewExternalSourceHandler(externalSourceRepo, externalItemRepo, ingestService, invalidateKnowledge, jobManager)
	externalItemHandler := adminhandlers.NewExternalItemHandler(externalItemRepo, invalidateKnowledge)
	jobHandler := jobs.NewHandler(jobManager)

	objectStore, err := storage.New(cfg.Storage)
	if err != nil {
		return nil, err
	}
	uploadsLogger := log.New(os.Stdout, "", 0)
	uploadsHandler := adminhandlers.NewUploadsHandler(objectStore, cfg.Upload, uploadsLogger)
	uploadLimiter := auth.NewRateLimiter(cfg.UploadRateLimitPerMin, cfg.UploadRateLimitBurst, 10*time.Minute)
	authHandler := authhandlers.NewHandler(authhandlers.Config{
		Users:             userRepo,
		Tokens:            tokenService,
		Throttle:          repos.NewLoginThrottle(database),
		Limiter:           auth.NewRateLimiter(cfg.LoginRateLimitPerMin, cfg.LoginRateLimitBurst, 10*time.Minute),
		RefreshCookieName: cfg.RefreshCookieName,
	})
	authenticated := middleware.Authn(tokenService, userRepo)

	engine.GET("/healthz", healthHandler.HandleHealth)
	engine.GET("/livez", healthHandler.HandleLiveness)
	engine.GET("/readyz", healthHandler.HandleReadiness)

	knowledgeLimiter := auth.NewRateLimiter(cfg.KnowledgeRateLimitPerMin, cfg.KnowledgeRateLimitBurst, 10*time.Minute)
	chatLimiter := auth.NewRateLimiter(cfg.ChatRateLimitPerMin, cfg.ChatRateLimitBurst, 10*time.Minute)

	// Contact requests are rare and each one needs a human, so the limit is low.
	leadLimiter := auth.NewRateLimiter(1, 5, 10*time.Minute)

	api := engine.Group("/api/v1")
	{
		api.POST("/chat", middleware.RateLimitByIP(chatLimiter), middleware.JSONLogger("chat"), chatHandler.HandleChat)
		api.POST("/chat/stream", middleware.RateLimitByIP(chatLimiter), middleware.JSONLogger("chat_stream"), chatHandler.HandleChatStream)
		api.GET("/knowledge-base", middleware.RateLimitByIP(knowledgeLimiter), middleware.JSONLogger("knowledge_base"), chatHandler.HandleKnowledgeBase)

		api.POST("/leads", middleware.RateLimitByIP(leadLimiter), leadHandler.Create)

		chats := api.Group("/chats", middleware.RateLimitByIP(auth.NewRateLimiter(60, 60, 10*time.Minute)))
		{
			chats.POST("", sessionHandler.CreateSession)
			chats.GET("", sessionHandler.ListSessions)
			chats.GET("/:id/messages", sessionHandler.GetMessages)
			chats.PATCH("/:id", sessionHandler.UpdateTitle)
			chats.DELETE("/:id", sessionHandler.DeleteSession)
		}
	}

	authGroup := engine.Group("/api/auth")
	{
		authGroup.POST("/login", authHandler.Login)
		authGroup.POST("/refresh", authHandler.Refresh)
		authGroup.POST("/logout", authHandler.Logout)
		authGroup.POST("/logout-all", authenticated, authHandler.LogoutAll)
		authGroup.POST("/password", authenticated, authHandler.ChangePassword)
	}

	adminGroup := engine.Group("/api/admin", authenticated, middleware.AuthzAdmin())
	{
		adminGroup.GET("/profile", profileHandler.Get)
		adminGroup.PUT("/profile", profileHandler.Put)

		analyticsGroup := adminGroup.Group("/analytics")
		{
			analyticsGroup.GET("/summary", analyticsHandler.Summary)
			analyticsGroup.GET("/events", analyticsHandler.Events)
			analyticsGroup.GET("/leads", analyticsHandler.Leads)
		}

		leads := adminGroup.Group("/leads")
		{
			leads.GET("", visitorsHandler.ListLeads)
			leads.GET("/export", visitorsHandler.ExportLeads)
			leads.DELETE("/:id", visitorsHandler.DeleteLead)
		}

		conversations := adminGroup.Group("/chats")
		{
			conversations.GET("", visitorsHandler.ListConversations)
			conversations.GET("/export", visitorsHandler.ExportConversations)
			conversations.GET("/:id", visitorsHandler.GetConversation)
			conversations.DELETE("/:id", visitorsHandler.DeleteConversation)
		}

		skills := adminGroup.Group("/skills")
		{
			skills.GET("", skillHandler.List)
			skills.POST("", skillHandler.Create)
			skills.PUT(":id", skillHandler.Update)
			skills.DELETE(":id", skillHandler.Delete)
			skills.PATCH("/reorder", skillHandler.Reorder)
		}

		services := adminGroup.Group("/services")
		{
			services.GET("", serviceHandler.List)
			services.POST("", serviceHandler.Create)
			services.PUT(":id", serviceHandler.Update)
			services.DELETE(":id", serviceHandler.Delete)
			services.PATCH("/reorder", serviceHandler.Reorder)
			services.PATCH(":id/toggle", serviceHandler.Toggle)
		}

		projects := adminGroup.Group("/projects")
		{
			projects.GET("", projectHandler.List)
			projects.POST("", projectHandler.Create)
			projects.PUT(":id", projectHandler.Update)
			projects.DELETE(":id", projectHandler.Delete)
			projects.PATCH("/reorder", projectHandler.Reorder)
			projects.PATCH(":id/feature", projectHandler.Feature)
		}

		external := adminGroup.Group("/external")
		{
			external.GET("/sources", externalSourceHandler.List)
			external.POST("/sources/:id/sync", externalSourceHandler.Sync)
			external.GET("/items", externalItemHandler.List)
			external.PATCH("/items/:id/visibility", externalItemHandler.ToggleVisibility)
		}

		personalization := adminGroup.Group("/personalization")
		{
			personalization.GET("", embeddingHandler.Summary)
			personalization.POST("/reindex", embeddingHandler.Reindex)
			personalization.POST("/reset", embeddingHandler.Reset)
			personalization.PATCH("/weight", embeddingHandler.UpdateWeight)
		}
		adminGroup.GET("/jobs/:id", jobHandler.Get)

		adminGroup.POST("/uploads", middleware.RateLimitByIP(uploadLimiter), uploadsHandler.Create)
	}

	httpSrv := &http.Server{
		Addr:         ":" + resolvePort(),
		Handler:      engine,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 120 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	return &Server{
		engine:     engine,
		httpServer: httpSrv,
		jobs:       jobManager,
		retention: retention.New(database, retention.Policy{
			ChatDays:      cfg.ChatRetentionDays,
			LeadDays:      cfg.LeadRetentionDays,
			AnalyticsDays: cfg.AnalyticsRetentionDays,
		}),
	}, nil
}

// Run starts the HTTP server and blocks until shutdown is requested via context.
func (s *Server) Run(ctx context.Context) error {
	cleanupCtx, stopCleanup := context.WithCancel(ctx)
	defer stopCleanup()
	s.retention.Start(cleanupCtx, 24*time.Hour)
	errCh := make(chan error, 1)
	go func() {
		if err := s.httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
			return
		}
		errCh <- nil
	}()

	select {
	case <-ctx.Done():
		if s.jobs != nil {
			s.jobs.Close()
		}
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := s.httpServer.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return <-errCh
	case err := <-errCh:
		return err
	}
}

// Engine exposes the underlying Gin engine for testing.
func (s *Server) Engine() *gin.Engine {
	return s.engine
}

func resolveProvider(cfg config.Config) ai.Provider {
	switch strings.ToLower(cfg.AIProvider) {
	case "gemini":
		if strings.TrimSpace(cfg.GoogleGenAIKey) == "" {
			log.Println("[warn] GOOGLE_GENAI_API_KEY is empty, using mock provider")
			return ai.NewMock()
		}
		return ai.NewGemini(cfg.GoogleGenAIKey, cfg.ChatModel)
	case "leapcell":
		if strings.TrimSpace(cfg.LeapcellAPIKey) == "" {
			log.Println("[warn] LEAPCELL_API_KEY is empty, using mock provider")
			return ai.NewMock()
		}
		return ai.NewLeapcell(cfg.LeapcellAPIKey, cfg.LeapcellProjectID, cfg.LeapcellTableID)
	case "mock", "":
		return ai.NewMock()
	default:
		log.Printf("[warn] unsupported AI_PROVIDER=%s, using mock provider", cfg.AIProvider)
		return ai.NewMock()
	}
}

func resolveEmbeddingProvider(cfg config.Config) embedding.Provider {
	if !cfg.EnablePersonalization {
		return nil
	}
	provider := strings.ToLower(strings.TrimSpace(cfg.EmbeddingProvider))
	switch provider {
	case "openai":
		key := strings.TrimSpace(os.Getenv("OPENAI_API_KEY"))
		if key == "" {
			log.Println("[warn] OPENAI_API_KEY missing, personalization provider disabled")
			return nil
		}
		return ai.NewOpenAIEmbedding(key, cfg.EmbeddingModel, cfg.EmbeddingDimension)
	default:
		log.Printf("[warn] unsupported EMBEDDING_PROVIDER=%s, disabling personalization", cfg.EmbeddingProvider)
		return nil
	}
}

func resolvePort() string {
	port := os.Getenv("PORT")
	if port == "" {
		return defaultPort
	}
	return port
}
