// Command external-sync reads every enabled external source once. It shares a
// lock with the API, so it never runs at the same time as a sync from the admin
// panel.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/db"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/logging"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/services/externalsync"
	"github.com/tanydotai/tanyai/backend/internal/services/ingest"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
)

func main() {
	slog.SetDefault(logging.New(os.Stderr, slog.LevelInfo))
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.ErrorContext(ctx, "external_sync_failed", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	databaseConfig, external, err := config.LoadExternalSync()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}
	connectCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	database, err := db.Open(connectCtx, databaseConfig.PostgresURL, databaseConfig.DBMaxOpenConns, databaseConfig.DBMaxIdleConns, databaseConfig.DBConnMaxLifetime)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	defer database.Close()

	knowledge := kb.NewAggregator(database, time.Minute)
	syncer := &externalsync.Syncer{
		Sources: repos.NewExternalSourceRepository(database),
		Items:   repos.NewExternalItemRepository(database),
		Fetcher: ingest.NewService(external.HTTPTimeout, external.RateLimitRPM, external.DomainAllowlist),
		Invalidate: func() {
			if err := knowledge.InvalidateContext(context.WithoutCancel(ctx)); err != nil {
				slog.WarnContext(ctx, "knowledge_invalidation_failed", "error", err)
			}
		},
	}
	if err := syncer.EnsureDefaults(ctx, external.SourcesDefault); err != nil {
		return fmt.Errorf("ensure default sources: %w", err)
	}

	manager := jobs.NewManager(database)
	job, err := manager.Run(ctx, jobs.KindExternalSync, func(ctx context.Context) (any, error) {
		reports, err := syncer.SyncAll(ctx)
		// The reports are the output of this command, also when a source failed.
		encoder := json.NewEncoder(os.Stdout)
		encoder.SetIndent("", "  ")
		return reports, errors.Join(err, encoder.Encode(reports))
	})
	if err != nil {
		return err
	}
	if job.Status != jobs.StatusSucceeded {
		return errors.New(*job.Error)
	}
	return nil
}
