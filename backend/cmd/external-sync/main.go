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
	"github.com/tanydotai/tanyai/backend/internal/tenant"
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
		Invalidate: func(ctx context.Context) {
			if err := knowledge.Invalidate(context.WithoutCancel(ctx)); err != nil {
				slog.WarnContext(ctx, "knowledge_invalidation_failed", "error", err)
			}
		},
	}
	if err := syncer.EnsureDefaults(tenant.With(ctx, tenant.Default), external.SourcesDefault); err != nil {
		return fmt.Errorf("ensure default sources: %w", err)
	}
	tenants, err := repos.NewTenantRepository(database).List(ctx)
	if err != nil {
		return fmt.Errorf("list tenants: %w", err)
	}

	// The reports are the output of this command, also when a source failed.
	reports := []externalsync.Report{}
	manager := jobs.NewManager(database)
	var errs []error
	for _, owner := range tenants {
		job, err := manager.Run(tenant.With(ctx, owner.ID), jobs.KindExternalSync, func(ctx context.Context) (any, error) {
			synced, err := syncer.SyncAll(ctx)
			reports = append(reports, synced...)
			return synced, err
		})
		if err == nil && job.Status != jobs.StatusSucceeded {
			err = errors.New(*job.Error)
		}
		if err != nil {
			errs = append(errs, fmt.Errorf("tenant %s: %w", owner.ID, err))
		}
	}
	encoder := json.NewEncoder(os.Stdout)
	encoder.SetIndent("", "  ")
	return errors.Join(append(errs, encoder.Encode(reports))...)
}
