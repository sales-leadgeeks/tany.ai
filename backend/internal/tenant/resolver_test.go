package tenant_test

import (
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestResolve(t *testing.T) {
	db := testdb.New(t)
	budi := uuid.New()
	db.MustExec(`INSERT INTO tenants (id, name) VALUES ($1, 'Budi')`, budi)
	db.MustExec(`INSERT INTO tenant_domains (domain, tenant_id) VALUES ('budi.example', $1), ('localhost:3001', $1)`, budi)
	resolver := tenant.NewResolver(db, true, []string{"https://main.example", "http://localhost:3000"})

	for name, tc := range map[string]struct {
		host, origin string
		want         uuid.UUID
	}{
		"site of the configuration":      {"api.example", "https://main.example", tenant.Default},
		"site of a tenant":               {"api.example", "https://Budi.example", budi},
		"with a port":                    {"api.example", "http://localhost:3001", budi},
		"site and API share the address": {"budi.example", "", budi},
		"the origin counts, not the API": {"budi.example", "https://main.example", tenant.Default},
		"unknown site":                   {"budi.example", "https://evil.example", uuid.Nil},
		"unknown host":                   {"10.0.0.5:8080", "", uuid.Nil},
		"no site at all":                 {"budi.example", "null", uuid.Nil},
	} {
		t.Run(name, func(t *testing.T) {
			request := httptest.NewRequest("GET", "/api/v1/knowledge-base", nil)
			request.Host = tc.host
			if tc.origin != "" {
				request.Header.Set("Origin", tc.origin)
			}
			for range 2 { // the second time from memory
				got, err := resolver.Resolve(request)
				require.Equal(t, tc.want, got)
				if tc.want == uuid.Nil {
					require.ErrorIs(t, err, tenant.ErrUnknown)
				} else {
					require.NoError(t, err)
				}
			}
		})
	}
	require.True(t, resolver.Allows(t.Context(), "https://budi.example"))
	require.False(t, resolver.Allows(t.Context(), "https://evil.example"))

	db.MustExec(`UPDATE tenant_domains SET domain = 'new.example' WHERE domain = 'budi.example'`)
	resolver.Forget()
	require.False(t, resolver.Allows(t.Context(), "https://budi.example"))
	require.True(t, resolver.Allows(t.Context(), "https://new.example"))
}

func TestOneTenantNeedsNoDomains(t *testing.T) {
	resolver := tenant.NewResolver(nil, false, nil)
	request := httptest.NewRequest("GET", "/", nil)
	request.Header.Set("Origin", "https://anything.example")
	id, err := resolver.Resolve(request)
	require.NoError(t, err)
	require.Equal(t, tenant.Default, id)
	require.False(t, resolver.Allows(t.Context(), "https://anything.example"), "CORS stays with FRONTEND_ORIGIN")
}

func TestNormalizeDomain(t *testing.T) {
	for raw, want := range map[string]string{
		" Example.COM ": "example.com", "https://www.example.com/": "www.example.com", "localhost:3001": "localhost:3001", "xn--bcher-kva.example": "xn--bcher-kva.example",
		"": "", "example.com/path": "", "a b.com": "", "*.example.com": "", "user@example.com": "", "10.0.0.1": "", "-a.example": "", "a..b": "", "example.com.": "", "javascript:x": "",
	} {
		got, ok := tenant.NormalizeDomain(raw)
		require.Equal(t, want, got, raw)
		require.Equal(t, want != "", ok, raw)
	}
}
