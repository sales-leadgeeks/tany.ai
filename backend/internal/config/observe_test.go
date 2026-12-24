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
