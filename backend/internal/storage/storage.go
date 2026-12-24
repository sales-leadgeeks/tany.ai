package storage

import (
	"context"
	"errors"
)

// ObjectStorage defines the behaviour for storing binary objects and returning public URLs.
type ObjectStorage interface {
	Put(ctx context.Context, key string, content []byte, contentType string) (string, error)
	// Check reports whether the service accepts the credentials and has the bucket.
	Check(ctx context.Context) error
}

// cacheControl lets browsers and CDNs keep a file forever. Every upload gets a
// new random name, so the content behind an address never changes.
const cacheControl = "public, max-age=31536000, immutable"

// ErrUnsupportedDriver is returned when the configured storage driver is unknown.
var ErrUnsupportedDriver = errors.New("storage: unsupported driver")
