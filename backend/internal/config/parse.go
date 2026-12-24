package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// envReader reads typed environment variables and keeps the first error, so
// callers can read many values and check once.
type envReader struct {
	err error
}

func (r *envReader) fail(key string, err error) {
	if r.err == nil {
		r.err = fmt.Errorf("invalid %s: %w", key, err)
	}
}

// parse applies fn to a set, non-empty variable. Unset variables leave the
// caller's default untouched.
func parse[T any](r *envReader, key string, target *T, fn func(string) (T, error)) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return
	}
	value, err := fn(raw)
	if err != nil {
		r.fail(key, err)
		return
	}
	*target = value
}

func (r *envReader) str(key string, target *string) {
	parse(r, key, target, func(raw string) (string, error) { return raw, nil })
}

func (r *envReader) boolean(key string, target *bool) {
	parse(r, key, target, strconv.ParseBool)
}

func (r *envReader) integer(key string, target *int) {
	parse(r, key, target, strconv.Atoi)
}

func (r *envReader) positiveInt(key string, target *int) {
	parse(r, key, target, func(raw string) (int, error) {
		value, err := strconv.Atoi(raw)
		if err != nil {
			return 0, err
		}
		if value <= 0 {
			return 0, errNotPositive
		}
		return value, nil
	})
}

// nonNegativeInt accepts zero, which the retention settings use for "keep forever".
func (r *envReader) nonNegativeInt(key string, target *int) {
	parse(r, key, target, func(raw string) (int, error) {
		value, err := strconv.Atoi(raw)
		if err != nil {
			return 0, err
		}
		if value < 0 {
			return 0, errNegative
		}
		return value, nil
	})
}

func (r *envReader) fraction(key string, target *float64) {
	parse(r, key, target, func(raw string) (float64, error) {
		value, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			return 0, err
		}
		return min(max(value, 0), 1), nil
	})
}

func (r *envReader) duration(key string, target *time.Duration) {
	parse(r, key, target, func(raw string) (time.Duration, error) {
		value, err := time.ParseDuration(raw)
		if err != nil {
			return 0, err
		}
		if value <= 0 {
			return 0, errNotPositive
		}
		return value, nil
	})
}

// units reads a positive integer expressed in unit, e.g. minutes or milliseconds.
func (r *envReader) units(key string, unit time.Duration, target *time.Duration) {
	count := 0
	r.positiveInt(key, &count)
	if count > 0 {
		*target = time.Duration(count) * unit
	}
}

func (r *envReader) list(key string, target *[]string) {
	parse(r, key, target, func(raw string) ([]string, error) {
		values := splitAndTrim(raw)
		if len(values) == 0 {
			return nil, errEmptyList
		}
		return values, nil
	})
}
