package repos

import (
	"context"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// orderedTable holds what services, projects and skills have in common: rows of a
// tenant that the owner puts in order. The name and the columns come from this
// package, never from a request.
type orderedTable[T any] struct {
	db       *sqlx.DB
	name     string
	columns  string
	sortable map[string]string
}

func (t orderedTable[T]) Get(ctx context.Context, id uuid.UUID) (T, error) {
	return t.one(ctx, `SELECT `+t.columns+` FROM `+t.name+` WHERE id = $1 AND tenant_id = $2`, id, tenant.ID(ctx))
}

// NextOrder returns the position after the last row.
func (t orderedTable[T]) NextOrder(ctx context.Context) (int, error) {
	var next int
	err := t.db.GetContext(ctx, &next, `SELECT COALESCE(MAX("order"), -1) + 1 FROM `+t.name+` WHERE tenant_id = $1`, tenant.ID(ctx))
	return next, err
}

func (t orderedTable[T]) List(ctx context.Context, params ListParams) ([]T, int64, error) {
	orderBy, err := params.ValidateSort(t.sortable, "order")
	if err != nil {
		return nil, 0, err
	}
	rows := []T{}
	if err := t.db.SelectContext(ctx, &rows,
		`SELECT `+t.columns+` FROM `+t.name+` WHERE tenant_id = $1 ORDER BY `+orderBy+`, id LIMIT $2 OFFSET $3`,
		tenant.ID(ctx), params.Limit, params.Offset()); err != nil {
		return nil, 0, err
	}
	var total int64
	if err := t.db.GetContext(ctx, &total, `SELECT COUNT(*) FROM `+t.name+` WHERE tenant_id = $1`, tenant.ID(ctx)); err != nil {
		return nil, 0, err
	}
	return rows, total, nil
}

func (t orderedTable[T]) Delete(ctx context.Context, id uuid.UUID) error {
	return execOne(ctx, t.db, `DELETE FROM `+t.name+` WHERE id = $1 AND tenant_id = $2`, id, tenant.ID(ctx))
}

// position is where a row goes.
type position struct {
	id    uuid.UUID
	order int
}

// reorder moves all rows or, when one of them does not exist, none.
func (t orderedTable[T]) reorder(ctx context.Context, positions []position) error {
	tx, err := t.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, p := range positions {
		if err := execOne(ctx, tx, `UPDATE `+t.name+` SET "order" = $1 WHERE id = $2 AND tenant_id = $3`, p.order, p.id, tenant.ID(ctx)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// one runs a query for a single row. No row means ErrNotFound.
func (t orderedTable[T]) one(ctx context.Context, query string, args ...any) (T, error) {
	var row, zero T
	if err := t.db.GetContext(ctx, &row, query, args...); err != nil {
		return zero, notFoundOr(err)
	}
	return row, nil
}
