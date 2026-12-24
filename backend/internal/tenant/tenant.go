// Package tenant keeps the owners of one installation apart. A tenant is an owner
// with their own site, content, visitors and admins. An installation has exactly
// one until MULTI_TENANT is switched on. See docs/ADR/019-multi-tenancy.md.
package tenant

import (
	"context"

	"github.com/google/uuid"
)

// Default owns everything in an installation with one tenant.
var Default = uuid.MustParse("00000000-0000-0000-0000-000000000001")

type contextKey struct{}

// With returns a context for work on behalf of a tenant.
func With(ctx context.Context, id uuid.UUID) context.Context {
	return context.WithValue(ctx, contextKey{}, id)
}

// ID returns the tenant of the context. Every query on a tenant's data has it as a
// condition. Without a tenant it is the zero UUID, which owns nothing and which
// the database refuses to store: a forgotten tenant yields no data instead of
// somebody else's.
func ID(ctx context.Context) uuid.UUID {
	id, _ := ctx.Value(contextKey{}).(uuid.UUID)
	return id
}
