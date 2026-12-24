package config

import (
	"log/slog"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestLoadLog(t *testing.T) {
	for _, tc := range []struct {
		appEnv, mode, level string
		want                LogConfig
	}{
		{"", "", "", LogConfig{slog.LevelInfo, developmentLogFile}},
		{"local", "stdout", "debug", LogConfig{slog.LevelDebug, ""}},
		{"production", "", "WARN", LogConfig{slog.LevelWarn, ""}},
		{"staging", "", "", LogConfig{slog.LevelInfo, ""}},
	} {
		t.Setenv("APP_ENV", tc.appEnv)
		t.Setenv("LOG_MODE", tc.mode)
		t.Setenv("LOG_LEVEL", tc.level)
		got, err := LoadLog()
		require.NoError(t, err)
		require.Equal(t, tc.want, got)
	}
	t.Setenv("LOG_LEVEL", "loud")
	_, err := LoadLog()
	require.ErrorContains(t, err, "LOG_LEVEL")
}

func TestObservabilityIsOptIn(t *testing.T) {
	setEnv(t, validEnv(nil))
	cfg, err := Load()
	require.NoError(t, err)
	require.False(t, cfg.Tracing)
	require.Empty(t, cfg.MetricsToken)

	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4318")
	t.Setenv("METRICS_TOKEN", "0123456789abcdef")
	cfg, err = Load()
	require.NoError(t, err)
	require.True(t, cfg.Tracing)
	require.Equal(t, "0123456789abcdef", cfg.MetricsToken)

	t.Setenv("OTEL_SDK_DISABLED", "true")
	t.Setenv("METRICS_TOKEN", "short")
	require.False(t, tracingEnabled())
	_, err = Load()
	require.ErrorContains(t, err, "METRICS_TOKEN")
}
