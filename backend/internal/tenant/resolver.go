package tenant

import (
	"context"
	"database/sql"
	"errors"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// ErrUnknown means that no tenant has the site the request is for.
var ErrUnknown = errors.New("unknown site")

const (
	cacheTTL = 30 * time.Second
	// maxCached bounds the memory that requests with made-up hosts can use.
	maxCached = 1000
)

// Resolver finds out whose site a visitor is on.
type Resolver struct {
	db *sqlx.DB
	// enabled is off in an installation with one tenant.
	enabled bool
	// defaults are the sites of the default tenant from the configuration.
	defaults []string

	mu    sync.Mutex
	cache map[string]cached
}

type cached struct {
	tenant  uuid.UUID
	expires time.Time
}

// NewResolver constructs a Resolver. The origins of the configuration belong to
// the default tenant.
func NewResolver(db *sqlx.DB, enabled bool, origins []string) *Resolver {
	r := &Resolver{db: db, enabled: enabled, cache: map[string]cached{}}
	for _, origin := range origins {
		if host := originHost(origin); host != "" {
			r.defaults = append(r.defaults, host)
		}
	}
	return r
}

// Enabled reports whether the installation has several tenants.
func (r *Resolver) Enabled() bool { return r.enabled }

// Reserved reports whether the configuration gives a domain to the default tenant.
// That wins over the database, so no other tenant can be reached there.
func (r *Resolver) Reserved(domain string) bool { return slices.Contains(r.defaults, domain) }

// Resolve returns the tenant of a public request. Browsers say in the Origin
// header which site a request comes from, and the web server does the same. A site
// that reaches the API under its own address needs no Origin.
//
// Anyone can send any Origin. That is fine: it only chooses between sites whose
// content is public.
func (r *Resolver) Resolve(request *http.Request) (uuid.UUID, error) {
	if !r.enabled {
		return Default, nil
	}
	host := strings.ToLower(request.Host)
	if origin := request.Header.Get("Origin"); origin != "" {
		host = originHost(origin)
	}
	return r.byHost(request.Context(), host)
}

// Allows reports whether browsers may use the API from an origin.
func (r *Resolver) Allows(ctx context.Context, origin string) bool {
	host := originHost(origin)
	if !r.enabled || host == "" {
		return false
	}
	_, err := r.byHost(ctx, host)
	return err == nil
}

func (r *Resolver) byHost(ctx context.Context, host string) (uuid.UUID, error) {
	if host == "" {
		return uuid.Nil, ErrUnknown
	}
	if slices.Contains(r.defaults, host) {
		return Default, nil
	}
	now := time.Now()
	r.mu.Lock()
	entry, known := r.cache[host]
	r.mu.Unlock()
	if !known || now.After(entry.expires) {
		var err error
		if entry.tenant, err = r.lookup(ctx, host); err != nil {
			return uuid.Nil, err
		}
		entry.expires = now.Add(cacheTTL)
		r.mu.Lock()
		if len(r.cache) >= maxCached {
			clear(r.cache)
		}
		r.cache[host] = entry
		r.mu.Unlock()
	}
	if entry.tenant == uuid.Nil {
		return uuid.Nil, ErrUnknown
	}
	return entry.tenant, nil
}

// lookup returns the zero UUID for an unknown host, which is worth remembering too.
func (r *Resolver) lookup(ctx context.Context, host string) (uuid.UUID, error) {
	var id uuid.UUID
	err := r.db.GetContext(ctx, &id, `SELECT tenant_id FROM tenant_domains WHERE domain = $1`, host)
	if errors.Is(err, sql.ErrNoRows) {
		return uuid.Nil, nil
	}
	return id, err
}

// Forget drops what is remembered about hosts, after a change of domains.
func (r *Resolver) Forget() {
	r.mu.Lock()
	defer r.mu.Unlock()
	clear(r.cache)
}

// originHost returns the host of an origin, with its port unless that is the usual
// one, or "" when it is not an HTTP origin.
func originHost(origin string) string {
	parsed, err := url.Parse(strings.TrimSpace(origin))
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") {
		return ""
	}
	return strings.ToLower(parsed.Host)
}

// NormalizeDomain checks a domain that an admin entered and returns it the way it
// is stored: lower case, without a scheme or a path. A port is allowed for
// development.
func NormalizeDomain(raw string) (string, bool) {
	domain := strings.ToLower(strings.TrimSpace(raw))
	domain = strings.TrimSuffix(strings.TrimPrefix(strings.TrimPrefix(domain, "https://"), "http://"), "/")
	parsed, err := url.Parse("https://" + domain)
	if err != nil || domain == "" || len(domain) > 253 || parsed.Host != domain || parsed.User != nil {
		return "", false
	}
	host := parsed.Hostname()
	if net.ParseIP(host) != nil || strings.HasSuffix(host, ".") {
		return "", false
	}
	for label := range strings.SplitSeq(host, ".") {
		if label == "" || len(label) > 63 || strings.Trim(label, "abcdefghijklmnopqrstuvwxyz0123456789-") != "" ||
			strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return "", false
		}
	}
	return domain, true
}
