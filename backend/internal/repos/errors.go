package repos

import (
	"database/sql"
	"errors"
)

var (
	// ErrNotFound indicates the requested record does not exist.
	ErrNotFound = errors.New("record not found")
	// ErrInvalidSortField indicates the sort field is not supported.
	ErrInvalidSortField = errors.New("invalid sort field")
	// ErrInvalidSortDirection indicates the sort direction is invalid.
	ErrInvalidSortDirection = errors.New("invalid sort direction")
)

// notFoundOr translates the driver's "no rows" into ErrNotFound.
func notFoundOr(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	return err
}
