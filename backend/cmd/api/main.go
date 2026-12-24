package main

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/db"
	"github.com/tanydotai/tanyai/backend/internal/logging"
	"github.com/tanydotai/tanyai/backend/internal/server"
)

func main() {
	slog.SetDefault(logging.New(os.Stdout, slog.LevelInfo))
	if err := run(); err != nil {
		slog.Error("api_failed", "error", err)
		os.Exit(1)
	}
}

func run() error {
	closeLog, err := setupLog()
	if err != nil {
		return fmt.Errorf("set up the log: %w", err)
	}
	defer closeLog()

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}
	if cfg.AppEnv != "local" && os.Getenv(gin.EnvGinMode) == "" {
		gin.SetMode(gin.ReleaseMode)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	connect, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	database, err := db.Open(connect, cfg.PostgresURL, cfg.DBMaxOpenConns, cfg.DBMaxIdleConns, cfg.DBConnMaxLifetime)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer func() { _ = database.Close() }()

	srv, err := server.New(database, cfg)
	if err != nil {
		return fmt.Errorf("init server: %w", err)
	}
	return srv.Run(ctx)
}

func setupLog() (closeLog func(), err error) {
	cfg, err := config.LoadLog()
	if err != nil {
		return nil, err
	}
	if cfg.File == "" {
		slog.SetDefault(logging.New(os.Stdout, cfg.Level))
		return func() {}, nil
	}
	if err := os.MkdirAll(filepath.Dir(cfg.File), 0o755); err != nil {
		return nil, err
	}
	file, err := os.OpenFile(cfg.File, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return nil, err
	}
	slog.SetDefault(logging.New(io.MultiWriter(os.Stdout, file), cfg.Level))
	return func() { _ = file.Close() }, nil
}
