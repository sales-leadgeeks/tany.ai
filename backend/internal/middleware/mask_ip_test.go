package middleware

import "testing"

func TestMaskIP(t *testing.T) {
	for raw, want := range map[string]string{
		"203.0.113.77":        "203.0.113.0/24",
		"::ffff:203.0.113.77": "203.0.113.0/24",
		"2001:db8:1:2::5":     "2001:db8:1::/48",
		"":                    "",
		"unknown":             "",
	} {
		if got := maskIP(raw); got != want {
			t.Errorf("maskIP(%q) = %q, want %q", raw, got, want)
		}
	}
}
