package middleware

import "net/netip"

// maskIP keeps only the network part of a client address (/24 for IPv4, /48
// for IPv6), which is enough to spot abuse patterns without logging an address
// that identifies one visitor.
func maskIP(raw string) string {
	addr, err := netip.ParseAddr(raw)
	if err != nil {
		return ""
	}
	addr = addr.Unmap().WithZone("")
	bits := 48
	if addr.Is4() {
		bits = 24
	}
	prefix, err := addr.Prefix(bits)
	if err != nil {
		return ""
	}
	return prefix.String()
}
