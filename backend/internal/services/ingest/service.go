package ingest

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/google/uuid"
	"github.com/microcosm-cc/bluemonday"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/temoto/robotstxt"
	"golang.org/x/time/rate"
)

const (
	defaultUserAgent       = "tanyai-external-sync/1.0"
	defaultMaxPages        = 64
	maxBodyBytes     int64 = 8 << 20 // 8 MiB safety limit
	defaultRetries         = 3
	maxRedirects           = 5
	// maxSitemapDepth stops sitemap indexes that refer to each other.
	maxSitemapDepth = 3

	maxTitleRunes   = 300
	maxSummaryRunes = 2_000
	maxContentRunes = 20_000
)

var errRobotsDisallowed = errors.New("disallowed by robots.txt")

// blockedNetworks are not reachable on the public internet, or lead back into a
// private network, and are not covered by the checks of the net package.
var blockedNetworks = func() []netip.Prefix {
	var prefixes []netip.Prefix
	for _, cidr := range []string{
		"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4",
		"64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001:db8::/32", "2002::/16",
	} {
		prefixes = append(prefixes, netip.MustParsePrefix(cidr))
	}
	return prefixes
}()

type conditionalHeaders struct {
	etag         *string
	lastModified *time.Time
}

// Service orchestrates syncing external knowledge sources.
type Service struct {
	client     *http.Client
	lookupIP   func(context.Context, string, string) ([]net.IP, error)
	limiter    *rate.Limiter
	sanitizer  *bluemonday.Policy
	allowlist  map[string]struct{}
	robotsMu   sync.Mutex
	robots     map[string]*robotstxt.RobotsData
	userAgent  string
	maxPages   int
	retryCount int
}

// Option configures the Service.
type Option func(*Service)

// WithUserAgent overrides the default user agent string.
func WithUserAgent(agent string) Option {
	return func(s *Service) {
		if strings.TrimSpace(agent) != "" {
			s.userAgent = agent
		}
	}
}

// WithMaxPages sets a cap on how many pages will be crawled per sync.
func WithMaxPages(max int) Option {
	return func(s *Service) {
		if max > 0 {
			s.maxPages = max
		}
	}
}

// WithRetry overrides the default retry attempts.
func WithRetry(retries int) Option {
	return func(s *Service) {
		if retries >= 0 {
			s.retryCount = retries
		}
	}
}

// NewService builds a Service with sane defaults.
func NewService(timeout time.Duration, rpm int, allowlist []string, opts ...Option) *Service {
	if timeout <= 0 {
		timeout = 8 * time.Second
	}
	if rpm <= 0 {
		rpm = 30
	}
	interval := time.Minute / time.Duration(rpm)
	if interval <= 0 {
		interval = time.Second
	}
	allowed := make(map[string]struct{}, len(allowlist))
	for _, host := range allowlist {
		host = normalizeHost(host)
		if host != "" {
			allowed[host] = struct{}{}
		}
	}

	svc := &Service{
		lookupIP:   net.DefaultResolver.LookupIP,
		limiter:    rate.NewLimiter(rate.Every(interval), 1),
		sanitizer:  bluemonday.StrictPolicy(),
		allowlist:  allowed,
		robots:     make(map[string]*robotstxt.RobotsData),
		userAgent:  defaultUserAgent,
		maxPages:   defaultMaxPages,
		retryCount: defaultRetries,
	}
	transport, ok := http.DefaultTransport.(*http.Transport)
	if !ok {
		transport = &http.Transport{}
	} else {
		transport = transport.Clone()
	}
	// External ingestion must connect directly to the validated destination;
	// environment proxies are not part of the source allowlist boundary.
	transport.Proxy = nil
	transport.DialContext = svc.dialContext
	svc.client = &http.Client{
		Timeout:   timeout,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= maxRedirects {
				return errors.New("too many redirects")
			}
			return svc.validateTarget(req.Context(), req.URL)
		},
	}
	for _, opt := range opts {
		opt(svc)
	}
	return svc
}

// Sync retrieves normalized items for a source. It performs conditional requests
// using the stored ETag/Last-Modified metadata.
func (s *Service) Sync(ctx context.Context, source Source) (Result, error) {
	if source.BaseURL == nil {
		return Result{}, errors.New("base url missing")
	}
	if err := s.validateTarget(ctx, source.BaseURL); err != nil {
		return Result{}, err
	}
	// The site may have changed its rules since the last sync.
	s.robotsMu.Lock()
	s.robots = make(map[string]*robotstxt.RobotsData)
	s.robotsMu.Unlock()

	sitemap, err := s.fetchSitemap(ctx, source)
	if err != nil {
		return Result{}, err
	}

	items, failed, err := s.fetchPages(ctx, source, sitemap.URLs)
	if err != nil {
		return Result{}, err
	}

	return Result{
		Items:        items,
		ETag:         sitemap.ETag,
		LastModified: sitemap.LastModified,
		FetchedAt:    time.Now(),
		FailedPages:  failed,
	}, nil
}

type sitemapPayload struct {
	URLs         []string
	ETag         *string
	LastModified *time.Time
}

func (s *Service) fetchSitemap(ctx context.Context, source Source) (sitemapPayload, error) {
	candidates := []string{"/sitemap-index.xml", "/sitemap.xml"}
	cond := &conditionalHeaders{etag: source.ETag, lastModified: source.LastModified}

	for _, path := range candidates {
		target := source.BaseURL.ResolveReference(&url.URL{Path: path})
		payload, err := s.retrieveSitemap(ctx, target, cond)
		if err == nil {
			return payload, nil
		}
		if errors.Is(err, ErrNotModified) {
			return sitemapPayload{}, ErrNotModified
		}
		// Try next candidate
	}
	return sitemapPayload{}, fmt.Errorf("no sitemap available for %s", source.BaseURL)
}

func (s *Service) retrieveSitemap(ctx context.Context, target *url.URL, cond *conditionalHeaders) (sitemapPayload, error) {
	resp, body, meta, err := s.fetch(ctx, target, cond, false)
	if err != nil {
		return sitemapPayload{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotModified {
		return sitemapPayload{}, ErrNotModified
	}
	if resp.StatusCode >= 400 {
		return sitemapPayload{}, fmt.Errorf("fetch sitemap %s: status %d", target, resp.StatusCode)
	}

	urls, err := s.parseSitemap(ctx, target, body, 1)
	if err != nil {
		return sitemapPayload{}, err
	}
	if len(urls) == 0 {
		return sitemapPayload{}, fmt.Errorf("sitemap empty for %s", target)
	}

	result := sitemapPayload{URLs: urls}
	if meta.etag != nil {
		result.ETag = meta.etag
	}
	if meta.lastModified != nil {
		result.LastModified = meta.lastModified
	}
	return result, nil
}

func (s *Service) parseSitemap(ctx context.Context, base *url.URL, body []byte, depth int) ([]string, error) {
	type urlEntry struct {
		Loc string `xml:"loc"`
	}
	type sitemapIndex struct {
		Sitemaps []urlEntry `xml:"sitemap"`
	}
	type urlSet struct {
		URLs []urlEntry `xml:"url"`
	}

	decoder := xml.NewDecoder(bytes.NewReader(body))
	decoder.Strict = false

	var root xml.Name
	for {
		token, err := decoder.Token()
		if err != nil {
			return nil, err
		}
		if start, ok := token.(xml.StartElement); ok {
			root = start.Name
			break
		}
	}

	decoder = xml.NewDecoder(bytes.NewReader(body))
	decoder.Strict = false

	var urls []string
	switch root.Local {
	case "sitemapindex":
		if depth >= maxSitemapDepth {
			return nil, errors.New("sitemap indexes are nested too deeply")
		}
		var index sitemapIndex
		if err := decoder.Decode(&index); err != nil {
			return nil, err
		}
		for _, entry := range index.Sitemaps {
			loc := strings.TrimSpace(entry.Loc)
			if loc == "" {
				continue
			}
			u, err := url.Parse(loc)
			if err != nil {
				continue
			}
			if !u.IsAbs() {
				u = base.ResolveReference(u)
			}
			if err := s.validateTarget(ctx, u); err != nil {
				continue
			}
			nested, err := s.retrieveNestedSitemap(ctx, u, depth+1)
			if err != nil {
				continue
			}
			urls = append(urls, nested...)
			if len(urls) >= s.maxPages {
				return urls[:s.maxPages], nil
			}
		}
	case "urlset":
		var set urlSet
		if err := decoder.Decode(&set); err != nil {
			return nil, err
		}
		for _, entry := range set.URLs {
			loc := strings.TrimSpace(entry.Loc)
			if loc == "" {
				continue
			}
			u, err := url.Parse(loc)
			if err != nil {
				continue
			}
			if !u.IsAbs() {
				u = base.ResolveReference(u)
			}
			if err := s.validateTarget(ctx, u); err != nil {
				continue
			}
			urls = append(urls, u.String())
			if len(urls) >= s.maxPages {
				return urls[:s.maxPages], nil
			}
		}
	default:
		return nil, fmt.Errorf("unsupported sitemap root %s", root.Local)
	}

	return urls, nil
}

func (s *Service) retrieveNestedSitemap(ctx context.Context, target *url.URL, depth int) ([]string, error) {
	resp, body, _, err := s.fetch(ctx, target, nil, false)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("nested sitemap %s returned %d", target, resp.StatusCode)
	}
	return s.parseSitemap(ctx, target, body, depth)
}

func (s *Service) fetchPages(ctx context.Context, source Source, urls []string) (items []models.ExternalItem, failed int, err error) {
	seen := make(map[string]struct{})

	for _, raw := range urls {
		if err := ctx.Err(); err != nil {
			return nil, 0, context.Cause(ctx)
		}
		if len(items) >= s.maxPages {
			break
		}
		pageURL, err := url.Parse(raw)
		if err != nil {
			continue
		}
		if err := s.ensureHostAllowed(pageURL.Host); err != nil {
			continue
		}
		resp, body, _, err := s.fetch(ctx, pageURL, nil, false)
		if err != nil {
			if !errors.Is(err, errRobotsDisallowed) {
				failed++
			}
			continue
		}
		func() {
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				// A page that is gone will not come back on the next sync.
				if resp.StatusCode >= 500 || resp.StatusCode == http.StatusTooManyRequests {
					failed++
				}
				return
			}
			normalized := s.extractItems(source, pageURL, body)
			for _, item := range normalized {
				if _, exists := seen[item.Hash]; exists {
					continue
				}
				seen[item.Hash] = struct{}{}
				items = append(items, item)
				if len(items) >= s.maxPages {
					break
				}
			}
		}()
	}

	return items, failed, nil
}

func (s *Service) extractItems(source Source, pageURL *url.URL, body []byte) []models.ExternalItem {
	doc, err := goquery.NewDocumentFromReader(bytes.NewReader(body))
	if err != nil {
		return nil
	}
	var results []models.ExternalItem
	doc.Find("script[type='application/ld+json']").Each(func(_ int, sel *goquery.Selection) {
		payload := strings.TrimSpace(sel.Text())
		if payload == "" {
			return
		}
		dec := json.NewDecoder(strings.NewReader(payload))
		dec.UseNumber()

		var data any
		if err := dec.Decode(&data); err != nil {
			return
		}
		switch value := data.(type) {
		case []any:
			for _, entry := range value {
				if item := s.itemFromLD(source, pageURL, entry); item != nil {
					results = append(results, *item)
				}
			}
		default:
			if item := s.itemFromLD(source, pageURL, value); item != nil {
				results = append(results, *item)
			}
		}
	})
	return results
}

func (s *Service) itemFromLD(source Source, pageURL *url.URL, entry any) *models.ExternalItem {
	obj, ok := entry.(map[string]any)
	if !ok {
		return nil
	}

	typeVal := stringFrom(obj["@type"])
	title := plainText(s.sanitizer, firstNonEmpty(
		stringFrom(obj["name"]),
		stringFrom(obj["headline"]),
		stringFrom(obj["title"]),
	), maxTitleRunes)
	if title == "" {
		return nil
	}

	summary := strings.TrimSpace(firstNonEmpty(
		stringFrom(obj["headline"]),
		stringFrom(obj["description"]),
	))
	content := strings.TrimSpace(firstNonEmpty(
		stringFrom(obj["about"]),
		stringFrom(obj["articleBody"]),
	))

	publishedAt := parseTime(stringFrom(obj["datePublished"]))

	metadata := models.JSONB{}
	if image := stringFrom(obj["image"]); image != "" {
		metadata["image"] = image
	}
	if source.Name != "" {
		metadata["sourceName"] = source.Name
	}

	sanitizedSummary := plainText(s.sanitizer, summary, maxSummaryRunes)
	sanitizedContent := plainText(s.sanitizer, content, maxContentRunes)

	hash := computeHash(pageURL.String(), title, sanitizedSummary, sanitizedContent)

	kind := inferKind(pageURL.Path, typeVal)

	item := models.ExternalItem{
		ID:       uuid.Nil,
		SourceID: source.ID,
		Kind:     kind,
		Title:    title,
		URL:      pageURL.String(),
		Metadata: metadata,
		Hash:     hash,
		Visible:  true,
	}
	if sanitizedSummary != "" {
		item.Summary = &sanitizedSummary
	}
	if sanitizedContent != "" {
		item.Content = &sanitizedContent
	}
	if publishedAt != nil {
		item.PublishedAt = publishedAt
	}

	return &item
}

func (s *Service) fetch(ctx context.Context, target *url.URL, cond *conditionalHeaders, skipRobot bool) (*http.Response, []byte, *conditionalHeaders, error) {
	if target == nil {
		return nil, nil, nil, errors.New("target url nil")
	}
	if !skipRobot {
		if err := s.ensureAllowed(ctx, target); err != nil {
			return nil, nil, nil, err
		}
	} else if err := s.validateTarget(ctx, target); err != nil {
		return nil, nil, nil, err
	}

	var lastErr error
	for attempt := 0; attempt < s.retryCount; attempt++ {
		if err := s.limiter.Wait(ctx); err != nil {
			return nil, nil, nil, err
		}

		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
		if err != nil {
			return nil, nil, nil, err
		}
		req.Header.Set("User-Agent", s.userAgent)
		if cond != nil {
			if cond.etag != nil {
				req.Header.Set("If-None-Match", *cond.etag)
			}
			if cond.lastModified != nil {
				req.Header.Set("If-Modified-Since", cond.lastModified.UTC().Format(http.TimeFormat))
			}
		}

		resp, err := s.client.Do(req)
		if err != nil {
			lastErr = err
			continue
		}

		body, err := readBody(resp.Body)
		resp.Body.Close()
		if err != nil {
			lastErr = err
			continue
		}

		resp.Body = io.NopCloser(bytes.NewReader(body))

		meta := &conditionalHeaders{}
		if etag := resp.Header.Get("ETag"); etag != "" {
			meta.etag = &etag
		}
		if lm := resp.Header.Get("Last-Modified"); lm != "" {
			if t, err := http.ParseTime(lm); err == nil {
				meta.lastModified = &t
			}
		}

		return resp, body, meta, nil
	}

	if lastErr == nil {
		lastErr = fmt.Errorf("failed to fetch %s", target)
	}
	return nil, nil, nil, lastErr
}

func (s *Service) ensureAllowed(ctx context.Context, target *url.URL) error {
	if err := s.validateTarget(ctx, target); err != nil {
		return err
	}
	return s.ensureRobots(ctx, target)
}

func (s *Service) validateTarget(ctx context.Context, target *url.URL) error {
	if target == nil {
		return errors.New("target url nil")
	}
	if !strings.EqualFold(target.Scheme, "https") {
		return fmt.Errorf("external source URL must use HTTPS: %s", target)
	}
	if target.User != nil {
		return fmt.Errorf("external source URL must not contain credentials: %s", target.Redacted())
	}
	if port := target.Port(); port != "" && port != "443" {
		return fmt.Errorf("external source URL must use the default port: %s", target)
	}
	host := normalizeHost(target.Hostname())
	if err := s.ensureHostAllowed(host); err != nil {
		return err
	}
	if isBlockedHostname(host) {
		return fmt.Errorf("blocked external source host %s", host)
	}
	if _, err := s.lookupPublicIPs(ctx, host); err != nil {
		return err
	}
	return nil
}

func (s *Service) ensureHostAllowed(host string) error {
	host = normalizeHost(host)
	if host == "" {
		return errors.New("empty host")
	}
	for allowed := range s.allowlist {
		if host == allowed || strings.HasSuffix(host, "."+allowed) {
			return nil
		}
	}
	return fmt.Errorf("host %s not in allowlist", host)
}

func normalizeHost(host string) string {
	host = strings.ToLower(strings.TrimSpace(host))
	if parsed, err := url.Parse("//" + host); err == nil && parsed.Hostname() != "" {
		host = parsed.Hostname()
	}
	return strings.TrimSuffix(host, ".")
}

func isBlockedHostname(host string) bool {
	host = normalizeHost(host)
	if host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return true
	}
	if host == "metadata" || host == "instance-data" || host == "metadata.google.internal" || strings.HasSuffix(host, ".metadata.google.internal") {
		return true
	}
	return false
}

func isBlockedIP(ip net.IP) bool {
	if ip == nil || ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast() {
		return true
	}
	addr, ok := netip.AddrFromSlice(ip)
	if !ok {
		return true
	}
	addr = addr.Unmap()
	return slices.ContainsFunc(blockedNetworks, func(network netip.Prefix) bool { return network.Contains(addr) })
}

func (s *Service) lookupPublicIPs(ctx context.Context, host string) ([]net.IP, error) {
	if isBlockedHostname(host) {
		return nil, fmt.Errorf("blocked external source host %s", host)
	}
	if ip := net.ParseIP(host); ip != nil {
		if isBlockedIP(ip) {
			return nil, fmt.Errorf("blocked external source IP %s", host)
		}
		return []net.IP{ip}, nil
	}
	lookupIP := s.lookupIP
	if lookupIP == nil {
		lookupIP = net.DefaultResolver.LookupIP
	}
	ips, err := lookupIP(ctx, "ip", host)
	if err != nil {
		return nil, fmt.Errorf("resolve external source host %s: %w", host, err)
	}
	public := make([]net.IP, 0, len(ips))
	for _, ip := range ips {
		if isBlockedIP(ip) {
			return nil, fmt.Errorf("external source host %s resolves to blocked IP %s", host, ip)
		}
		public = append(public, ip)
	}
	if len(public) == 0 {
		return nil, fmt.Errorf("external source host %s has no public address", host)
	}
	return public, nil
}

func (s *Service) dialContext(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, fmt.Errorf("invalid external source address %s: %w", address, err)
	}
	ips, err := s.lookupPublicIPs(ctx, normalizeHost(host))
	if err != nil {
		return nil, err
	}
	dialer := &net.Dialer{}
	var lastErr error
	for _, ip := range ips {
		conn, err := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
		lastErr = err
	}
	if lastErr == nil {
		lastErr = errors.New("no public address available")
	}
	return nil, lastErr
}

func (s *Service) ensureRobots(ctx context.Context, target *url.URL) error {
	s.robotsMu.Lock()
	data, ok := s.robots[target.Host]
	s.robotsMu.Unlock()

	if !ok {
		robotsURL := &url.URL{Scheme: target.Scheme, Host: target.Host, Path: "/robots.txt"}
		resp, body, _, err := s.fetch(ctx, robotsURL, nil, true)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusNotFound {
			data = nil
		} else {
			parsed, err := robotstxt.FromStatusAndBytes(resp.StatusCode, body)
			if err != nil {
				return err
			}
			data = parsed
		}
		s.robotsMu.Lock()
		s.robots[target.Host] = data
		s.robotsMu.Unlock()
	}

	if data == nil {
		return nil
	}
	group := data.FindGroup(s.userAgent)
	if group == nil {
		group = data.FindGroup("*")
	}
	if group == nil {
		return nil
	}
	if !group.Test(target.Path) {
		return fmt.Errorf("%w: %s", errRobotsDisallowed, target)
	}
	return nil
}

// plainText strips markup and limits the length. The result is text, not HTML:
// it is escaped again wherever it is displayed.
func plainText(policy *bluemonday.Policy, value string, maxRunes int) string {
	text := []rune(strings.TrimSpace(html.UnescapeString(policy.Sanitize(value))))
	return strings.TrimSpace(string(text[:min(len(text), maxRunes)]))
}

func computeHash(values ...string) string {
	hasher := sha256.New()
	for _, value := range values {
		hasher.Write([]byte(value))
		hasher.Write([]byte{0})
	}
	return hex.EncodeToString(hasher.Sum(nil))
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		trimmed := strings.TrimSpace(value)
		if trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func stringFrom(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case fmt.Stringer:
		return v.String()
	case json.Number:
		return v.String()
	default:
		return ""
	}
}

func parseTime(raw string) *time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	layouts := []string{time.RFC3339, "2006-01-02", time.RFC1123, "2006-01"}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, raw); err == nil {
			return &t
		}
	}
	return nil
}

func inferKind(path, typeVal string) string {
	lower := strings.ToLower(path)
	switch {
	case strings.Contains(lower, "/project"):
		return "project"
	case strings.Contains(lower, "/service"):
		return "service"
	case strings.Contains(lower, "/blog") || strings.Contains(lower, "/post"):
		return "post"
	}

	switch strings.ToLower(typeVal) {
	case "creativework", "project", "portfolio":
		return "project"
	case "service", "offer":
		return "service"
	default:
		return "post"
	}
}

func readBody(body io.ReadCloser) ([]byte, error) {
	if body == nil {
		return nil, errors.New("nil body")
	}
	limited := io.LimitReader(body, maxBodyBytes)
	data, err := io.ReadAll(limited)
	if err != nil {
		return nil, err
	}
	return data, nil
}
