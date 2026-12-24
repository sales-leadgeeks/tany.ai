package config

import (
	"errors"
	"fmt"
	"net/netip"
	"net/url"
	"strings"
)

// privateNetworks is what "private" stands for in TRUSTED_PROXIES: the ranges
// that load balancers of container platforms connect from.
var privateNetworks = []string{"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "127.0.0.0/8", "fc00::/7", "::1/128"}

func readNetwork(env *envReader, cfg *Config) error {
	var origins, proxies []string
	env.list("FRONTEND_ORIGIN", &origins)
	env.list("TRUSTED_PROXIES", &proxies)

	if cfg.AppEnv != "production" {
		cfg.FrontendOrigins = []string{"http://localhost:3000", "http://127.0.0.1:3000"}
	}
	for _, raw := range origins {
		origin, err := NormalizeOrigin(raw)
		if err != nil {
			return fmt.Errorf("invalid FRONTEND_ORIGIN: %w", err)
		}
		cfg.FrontendOrigins = append(cfg.FrontendOrigins, origin)
	}
	for _, raw := range proxies {
		if strings.EqualFold(raw, "private") {
			cfg.TrustedProxies = append(cfg.TrustedProxies, privateNetworks...)
			continue
		}
		_, prefixErr := netip.ParsePrefix(raw)
		_, addrErr := netip.ParseAddr(raw)
		if prefixErr != nil && addrErr != nil {
			return fmt.Errorf("invalid TRUSTED_PROXIES: %q is not an address, a network or \"private\"", raw)
		}
		cfg.TrustedProxies = append(cfg.TrustedProxies, raw)
	}
	return nil
}

// NormalizeOrigin returns an origin the way browsers send it: lower case and
// without the default port.
func NormalizeOrigin(raw string) (string, error) {
	invalid := fmt.Errorf("%q must look like https://example.com", raw)
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return "", errors.Join(invalid, err)
	}
	scheme, host, port := strings.ToLower(parsed.Scheme), strings.ToLower(parsed.Hostname()), parsed.Port()
	if (scheme != "https" && scheme != "http") || host == "" || parsed.User != nil ||
		strings.Trim(parsed.Path, "/") != "" || parsed.RawQuery != "" || parsed.Fragment != "" || strings.Contains(host, "*") {
		return "", invalid
	}
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	if port == "" || (scheme == "https" && port == "443") || (scheme == "http" && port == "80") {
		return scheme + "://" + host, nil
	}
	return scheme + "://" + host + ":" + port, nil
}
