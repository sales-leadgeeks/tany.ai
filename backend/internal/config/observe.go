package config

import (
	"log/slog"
	"strings"
)

// LogConfig says how much is logged and where to.
type LogConfig struct {
	Level slog.Level
	// File also receives the log lines, for development.
	File string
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
