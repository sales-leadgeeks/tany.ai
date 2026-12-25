package server

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/ai"
	"github.com/tanydotai/tanyai/backend/internal/analytics"
	"github.com/tanydotai/tanyai/backend/internal/assistant"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/handlers"
	adminhandlers "github.com/tanydotai/tanyai/backend/internal/handlers/admin"
	authhandlers "github.com/tanydotai/tanyai/backend/internal/handlers/auth"
	"github.com/tanydotai/tanyai/backend/internal/health"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/metrics"
	"github.com/tanydotai/tanyai/backend/internal/middleware"
	"github.com/tanydotai/tanyai/backend/internal/ratelimit"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/retention"
	"github.com/tanydotai/tanyai/backend/internal/services/externalsync"
	"github.com/tanydotai/tanyai/backend/internal/services/ingest"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/storage"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

const defaultPort = "8080"

// Server wraps the Gin engine and exposes helpers for running the HTTP API.
type Server struct {
	engine          *gin.Engine
	httpServer      *http.Server
	health          *health.Handler
	monitor         *health.Monitor
	jobs            *jobs.Manager
	retention       *retention.Service
	shutdownTimeout time.Duration
}

const (
	// Time limits per kind of request. Database queries and calls to other
	// services stop when the limit is reached.
	requestTimeout = 15 * time.Second
	uploadTimeout  = 60 * time.Second
	// An answer has to arrive before the fallback needs time to be sent, and
	// both before the connection is closed.
	answerTimeout = 90 * time.Second
	longTimeout   = 110 * time.Second
	writeTimeout  = 120 * time.Second

	// abortGrace is how long cut-off requests get to finish up.
	abortGrace        = 5 * time.Second
	retentionInterval = 24 * time.Hour
)

// New constructs an HTTP server with all routes and middleware registered.
func New(database *sqlx.DB, cfg config.Config) (*Server, error) {
	tenants := tenant.NewResolver(database, cfg.MultiTenant, cfg.FrontendOrigins)
	// Work that no request asked for belongs to the default tenant.
	installation := tenant.With(context.Background(), tenant.Default)

	engine := gin.New()
	engine.HandleMethodNotAllowed = true
	engine.NoRoute(func(c *gin.Context) {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "route not found", nil)
	})
	engine.NoMethod(func(c *gin.Context) {
		httpapi.RespondError(c, http.StatusMethodNotAllowed, httpapi.ErrorCodeMethodNotAllowed, "method not allowed", nil)
	})
	// Without TRUSTED_PROXIES the header is ignored, because any client can send it.
	if err := engine.SetTrustedProxies(cfg.TrustedProxies); err != nil {
		return nil, err
	}
	engine.RemoteIPHeaders = []string{"X-Forwarded-For"}
	engine.Use(middleware.RequestID(), middleware.Observe(), middleware.RecoverWithLog(), middleware.SecurityHeaders(), middleware.CORS(cfg.FrontendOrigins, tenants))

	var counters ratelimit.Store = ratelimit.NewMemory()
	if cfg.RateLimitStore == config.RateLimitStorePostgres {
		counters = ratelimit.NewPostgres(database)
	}
	limiter := ratelimit.New(counters, cfg.JWTSecret)

	aggregator := kb.NewAggregator(database, cfg.KnowledgeCacheTTL)
	analyticsRepo := analytics.NewRepository(database)
	analyticsService := analytics.NewService(analyticsRepo, cfg.EnableAnalytics)
	usageStore := analytics.NewUsageStore(database)
	analyticsHandler := analytics.NewHandler(analyticsService, usageStore)

	chatHistoryRepo := repos.NewChatHistoryRepository(database)
	sessionRepo := repos.NewSessionRepository(database)
	if chat := cfg.AI.Providers[cfg.AI.ChatProvider]; !chat.Configured {
		slog.Warn("ai_provider_not_configured", "provider", cfg.AI.ChatProvider, "missing", chat.Setting)
	}
	models := assistant.NewService(repos.NewSettingsRepository(database), usageStore, cfg)
	modelsHandler := assistant.NewHandler(models)
	personalizer := embedding.NewService(embedding.NewRepository(database), models, embedding.Options{
		Enabled:   cfg.EnablePersonalization,
		Dimension: ai.EmbeddingDimensions,
		CacheTTL:  cfg.EmbeddingCacheTTL,
	})
	jobManager := jobs.NewManager(database)
	invalidateKnowledge := func(ctx context.Context) {
		// The change is committed, so it has to be announced even when the admin
		// has closed the page.
		if err := aggregator.Invalidate(context.WithoutCancel(ctx)); err != nil {
			slog.ErrorContext(ctx, "knowledge_invalidation_failed", "error", err)
		}
	}
	embeddingHandler := embedding.NewHandler(personalizer, aggregator, invalidateKnowledge, jobManager)

	chatHandler := handlers.NewChatHandler(handlers.ChatHandlerConfig{
		Knowledge:     aggregator,
		Assistant:     models,
		History:       chatHistoryRepo,
		Sessions:      sessionRepo,
		Analytics:     analyticsService,
		Personalizer:  personalizer,
		MaxConcurrent: cfg.MaxConcurrentChats,
		AnswerTimeout: answerTimeout,
	})
	sessionHandler := handlers.NewSessionHandler(sessionRepo, chatHistoryRepo)
	leadRepo := repos.NewLeadRepository(database)
	leadHandler := handlers.NewLeadHandler(leadRepo, analyticsService)
	visitorsHandler := adminhandlers.NewVisitorsHandler(leadRepo, repos.NewConversationRepository(database))

	externalSourceRepo := repos.NewExternalSourceRepository(database)
	externalItemRepo := repos.NewExternalItemRepository(database)
	ingestService := ingest.NewService(cfg.External.HTTPTimeout, cfg.External.RateLimitRPM, cfg.External.DomainAllowlist)

	syncer := &externalsync.Syncer{Sources: externalSourceRepo, Items: externalItemRepo, Fetcher: ingestService, Invalidate: invalidateKnowledge}
	if err := syncer.EnsureDefaults(installation, cfg.External.SourcesDefault); err != nil {
		return nil, err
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
	externalSourceHandler := adminhandlers.NewExternalSourceHandler(externalSourceRepo, syncer, jobManager)
	externalItemHandler := adminhandlers.NewExternalItemHandler(externalItemRepo, invalidateKnowledge)
	jobHandler := jobs.NewHandler(jobManager)
	tenantsHandler := adminhandlers.NewTenantsHandler(repos.NewTenantRepository(database), tenants)

	objectStore, err := storage.New(cfg.Storage)
	if err != nil {
		return nil, err
	}
	monitor := health.NewMonitor(
		health.Check{Name: "storage", Run: objectStore.Check},
		health.Check{Name: "ai", Run: models.Check},
	)
	healthHandler := health.NewHandler(database, monitor)
	uploadsHandler := adminhandlers.NewUploadsHandler(objectStore, cfg.Upload)
	authHandler := authhandlers.NewHandler(authhandlers.Config{
		Users:             userRepo,
		Tokens:            tokenService,
		Throttle:          repos.NewLoginThrottle(database),
		Limiter:           limiter,
		LoginLimit:        cfg.Limits.Login,
		RefreshCookieName: cfg.RefreshCookieName,
	})
	authenticated := middleware.Authn(tokenService, userRepo)

	engine.GET("/healthz", middleware.Deprecated(middleware.Deprecation{
		Since:     time.Date(2026, time.December, 24, 0, 0, 0, 0, time.UTC),
		Sunset:    time.Date(2027, time.July, 1, 0, 0, 0, 0, time.UTC),
		Successor: "/readyz",
	}), healthHandler.Healthy)
	engine.GET("/livez", healthHandler.Live)
	engine.GET("/readyz", healthHandler.Ready)
	engine.GET("/metrics", gin.WrapH(metrics.Handler(database.DB, cfg.MetricsToken)))

	perAddress := func(rule ratelimit.Rule) gin.HandlerFunc {
		return middleware.RateLimit(limiter, rule, middleware.ClientAddress)
	}
	perVisitor := middleware.RateLimit(limiter, cfg.Limits.ChatVisitor, handlers.VisitorOwner)

	short, long := middleware.Timeout(requestTimeout), middleware.Timeout(longTimeout)

	api := engine.Group("/api/v1", middleware.Tenant(tenants))
	{
		api.POST("/chat", perAddress(cfg.Limits.Chat), perVisitor, long, chatHandler.HandleChat)
		api.POST("/chat/stream", perAddress(cfg.Limits.Chat), perVisitor, long, chatHandler.HandleChatStream)
		api.GET("/knowledge-base", middleware.RateLimit(limiter, cfg.Limits.Knowledge, middleware.SiteAndAddress), short, chatHandler.HandleKnowledgeBase)

		// Contact requests are rare and each one needs a human, so the limit is low.
		api.POST("/leads", perAddress(ratelimit.Per("leads", 1, time.Minute, 5)), short, leadHandler.Create)

		chats := api.Group("/chats", perAddress(ratelimit.Per("sessions", 60, time.Minute, 60)), short)
		{
			chats.POST("", sessionHandler.CreateSession)
			chats.GET("", sessionHandler.ListSessions)
			chats.GET("/:id/messages", sessionHandler.GetMessages)
			chats.PATCH("/:id", sessionHandler.UpdateTitle)
			chats.DELETE("/:id", sessionHandler.DeleteSession)
		}
	}

	// Generous, because all admins arrive from the address of the web server. It
	// bounds the expensive password hashing; accounts have their own limits.
	authGroup := engine.Group("/api/auth", perAddress(ratelimit.Per("auth", 120, time.Minute, 120)), short)
	{
		authGroup.POST("/login", authHandler.Login)
		authGroup.POST("/refresh", authHandler.Refresh)
		authGroup.POST("/logout", authHandler.Logout)
		authGroup.POST("/logout-all", authenticated, authHandler.LogoutAll)
		authGroup.POST("/password", authenticated, authHandler.ChangePassword)
	}

	// These take longer than the other admin requests.
	transfers := engine.Group("/api/admin", long, authenticated, middleware.AuthzAdmin())
	{
		transfers.GET("/leads/export", visitorsHandler.ExportLeads)
		transfers.GET("/chats/export", visitorsHandler.ExportConversations)
		transfers.POST("/uploads", perAddress(cfg.Limits.Upload), uploadsHandler.Create)
		// Waits for an AI provider, and every call costs money.
		transfers.POST("/ai/test", middleware.AuthzInstallation(), perAddress(ratelimit.Per("ai_test", 10, time.Minute, 10)), modelsHandler.Test)
	}

	adminGroup := engine.Group("/api/admin", short, authenticated, middleware.AuthzAdmin())
	{
		adminGroup.GET("/profile", profileHandler.Get)
		adminGroup.PUT("/profile", profileHandler.Put)

		// These concern every tenant.
		installationGroup := adminGroup.Group("", middleware.AuthzInstallation())
		{
			installationGroup.GET("/ai/settings", modelsHandler.Get)
			installationGroup.PUT("/ai/settings", modelsHandler.Put)
			installationGroup.DELETE("/ai/settings", modelsHandler.Delete)
			installationGroup.GET("/tenants", tenantsHandler.List)
			installationGroup.POST("/tenants", tenantsHandler.Create)
			installationGroup.PUT("/tenants/:id", tenantsHandler.Update)
			installationGroup.DELETE("/tenants/:id", tenantsHandler.Delete)
		}

		analyticsGroup := adminGroup.Group("/analytics")
		{
			analyticsGroup.GET("/summary", analyticsHandler.Summary)
			analyticsGroup.GET("/events", analyticsHandler.Events)
			analyticsGroup.GET("/leads", analyticsHandler.Leads)
			analyticsGroup.GET("/ai-usage", analyticsHandler.Usage)
		}

		leads := adminGroup.Group("/leads")
		{
			leads.GET("", visitorsHandler.ListLeads)
			leads.DELETE("/:id", visitorsHandler.DeleteLead)
		}

		conversations := adminGroup.Group("/chats")
		{
			conversations.GET("", visitorsHandler.ListConversations)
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
	}

	return &Server{
		engine: engine,
		httpServer: &http.Server{
			Addr:              ":" + Port(),
			Handler:           engine,
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       uploadTimeout,
			WriteTimeout:      writeTimeout,
			IdleTimeout:       60 * time.Second,
			MaxHeaderBytes:    32 << 10,
		},
		health:          healthHandler,
		monitor:         monitor,
		jobs:            jobManager,
		shutdownTimeout: cfg.ShutdownTimeout,
		retention: retention.New(database, retention.Policy{
			ChatDays:      cfg.ChatRetentionDays,
			LeadDays:      cfg.LeadRetentionDays,
			AnalyticsDays: cfg.AnalyticsRetentionDays,
		}),
	}, nil
}

// Run starts the HTTP server and blocks until ctx ends and everything in
// progress has finished, or the shutdown timeout has passed.
func (s *Server) Run(ctx context.Context) error {
	listener, err := net.Listen("tcp", s.httpServer.Addr)
	if err != nil {
		return err
	}
	return s.serve(ctx, listener)
}

func (s *Server) serve(ctx context.Context, listener net.Listener) error {
	// Requests get this context, so they can be told to stop.
	requests, stopRequests := context.WithCancel(context.Background())
	defer stopRequests()
	s.httpServer.BaseContext = func(net.Listener) context.Context { return requests }

	background, stopBackground := context.WithCancel(tenant.With(context.Background(), tenant.Default))
	defer stopBackground()
	s.jobs.Every(background, retentionInterval, jobs.KindRetention, func(ctx context.Context) (any, error) {
		return s.retention.Run(ctx)
	})

	go s.monitor.Run(background)

	failed := make(chan error, 1)
	go func() { failed <- s.httpServer.Serve(listener) }()
	slog.Info("server_started", "address", listener.Addr().String())
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}

	slog.Info("server_stopping", "timeout", s.shutdownTimeout.String())
	s.health.Drain()
	stopBackground()
	deadline, cancel := context.WithTimeout(context.Background(), s.shutdownTimeout)
	defer cancel()
	jobsDone := make(chan struct{})
	go func() {
		s.jobs.Close(deadline)
		close(jobsDone)
	}()
	// Shutdown waits for answers that are being streamed.
	err := s.httpServer.Shutdown(deadline)
	if errors.Is(err, context.DeadlineExceeded) {
		// Cut the rest off, but let the handlers store what they have.
		slog.Warn("server_stopped_open_requests")
		stopRequests()
		grace, cancelGrace := context.WithTimeout(context.Background(), abortGrace)
		defer cancelGrace()
		if err = s.httpServer.Shutdown(grace); err != nil {
			err = s.httpServer.Close()
		}
	}
	<-jobsDone
	slog.Info("server_stopped")
	return err
}

// Engine exposes the underlying Gin engine for testing.
func (s *Server) Engine() *gin.Engine {
	return s.engine
}

// Port is where the server listens.
func Port() string {
	port := os.Getenv("PORT")
	if port == "" {
		return defaultPort
	}
	return port
}
