package config

import (
	"log/slog"
	"os"
	"strconv"
	"strings"
)

// LogConfig says how much is logged and where to.
type LogConfig struct {
	Level slog.Level
	// File also receives the log lines, for development.
	File string
}

// minMetricsToken keeps the token from being guessed.
const minMetricsToken = 16

// tracingEnabled reports whether spans have somewhere to go. The OpenTelemetry
// SDK reads the other OTEL_* variables itself.
func tracingEnabled() bool {
	disabled, _ := strconv.ParseBool(os.Getenv("OTEL_SDK_DISABLED"))
	return !disabled && (os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT") != "" || os.Getenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT") != "")
}

const developmentLogFile = "logs/api.log"

// LoadLog reads the log settings on their own, so that problems with the rest of
// the configuration can be logged.
func LoadLog() (LogConfig, error) {
	env := &envReader{}
	var mode string
	cfg := LogConfig{Level: slog.LevelInfo}
	env.str("LOG_MODE", &mode)
	parse(env, "LOG_LEVEL", &cfg.Level, func(raw string) (level slog.Level, err error) {
		return level, level.UnmarshalText([]byte(raw))
	})
	if !strings.EqualFold(mode, "stdout") && getEnv("APP_ENV", defaultAppEnv) == defaultAppEnv {
		cfg.File = developmentLogFile
	}
	return cfg, env.err
}
