package main

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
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
	"github.com/tanydotai/tanyai/backend/internal/tracing"
)

func main() {
	command := ""
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	switch command {
	case "":
		slog.SetDefault(logging.New(os.Stdout, slog.LevelInfo))
		if err := run(); err != nil {
			slog.Error("api_failed", "error", err)
			os.Exit(1)
		}
	case "healthcheck":
		os.Exit(healthcheck())
	case "reset-password":
		if err := resetPassword(os.Args[2:], os.Stdin); err != nil {
			fmt.Fprintln(os.Stderr, "reset-password:", err)
			os.Exit(1)
		}
		fmt.Println("The password is changed and all sessions of the account have ended.")
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q; use healthcheck, reset-password or nothing\n", command)
		os.Exit(2)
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

	if cfg.Tracing {
		sendRemaining, err := tracing.Setup(context.Background())
		if err != nil {
			return fmt.Errorf("set up tracing: %w", err)
		}
		defer func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if err := sendRemaining(ctx); err != nil {
				slog.Warn("tracing_shutdown_failed", "error", err)
			}
		}()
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

// healthcheck asks the server in the same container whether it is ready. The
// image has no other program that could.
func healthcheck() int {
	client := http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get("http://127.0.0.1:" + server.Port() + "/readyz")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, resp.Status)
		return 1
	}
	return 0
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
