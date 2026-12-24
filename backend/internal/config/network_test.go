package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNormalizeOrigin(t *testing.T) {
	for raw, want := range map[string]string{
		" https://Example.com/ ":  "https://example.com",
		"https://example.com:443": "https://example.com",
		"http://localhost:3000":   "http://localhost:3000",
		"http://[::1]:3000":       "http://[::1]:3000",
	} {
		got, err := NormalizeOrigin(raw)
		require.NoError(t, err, raw)
		require.Equal(t, want, got)
	}
	for _, raw := range []string{
		"", "*", "example.com", "https://*.example.com", "https://example.com/path", "https://example.com?x=1",
		"https://user@example.com", "https://example.com:bad", "ftp://example.com", "null",
	} {
		_, err := NormalizeOrigin(raw)
		require.Error(t, err, raw)
	}
}

func TestLoadNetwork(t *testing.T) {
	setEnv(t, validEnv(nil))
	t.Setenv("FRONTEND_ORIGIN", "https://a.example, https://B.example/")
	t.Setenv("TRUSTED_PROXIES", "private, 203.0.113.0/24, 198.51.100.7")

	cfg, err := Load()
	require.NoError(t, err)
	require.Contains(t, cfg.FrontendOrigins, "http://localhost:3000")
	require.Contains(t, cfg.FrontendOrigins, "https://b.example")
	require.Contains(t, cfg.TrustedProxies, "10.0.0.0/8")
	require.Contains(t, cfg.TrustedProxies, "198.51.100.7")

	t.Setenv("APP_ENV", "production")
	cfg, err = Load()
	require.NoError(t, err)
	require.Equal(t, []string{"https://a.example", "https://b.example"}, cfg.FrontendOrigins, "production does not trust localhost")

	t.Setenv("TRUSTED_PROXIES", "everyone")
	_, err = Load()
	require.ErrorContains(t, err, "TRUSTED_PROXIES")
	t.Setenv("TRUSTED_PROXIES", "")
	t.Setenv("FRONTEND_ORIGIN", "https://*.example")
	_, err = Load()
	require.ErrorContains(t, err, "FRONTEND_ORIGIN")
	t.Setenv("FRONTEND_ORIGIN", "")
	t.Setenv("RATE_LIMIT_STORE", "redis")
	_, err = Load()
	require.ErrorContains(t, err, "RATE_LIMIT_STORE")
}
