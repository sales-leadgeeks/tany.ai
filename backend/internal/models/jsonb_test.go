package models

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestJSONBRoundTrip(t *testing.T) {
	stored, err := JSONB{"tags": []any{"a"}, "count": 2.0}.Value()
	require.NoError(t, err)
	for _, value := range []any{stored, string(stored.([]byte))} {
		var read JSONB
		require.NoError(t, read.Scan(value))
		require.Equal(t, JSONB{"tags": []any{"a"}, "count": 2.0}, read)
	}

	// Columns are NOT NULL, so nothing is stored as an empty object, and read as one.
	stored, err = JSONB(nil).Value()
	require.NoError(t, err)
	require.Equal(t, []byte("{}"), stored)
	for _, value := range []any{nil, "", []byte("{}")} {
		read := JSONB{"old": true}
		require.NoError(t, read.Scan(value))
		require.Equal(t, JSONB{}, read)
	}
}

func TestJSONBRefusesWhatItCannotHold(t *testing.T) {
	_, err := JSONB{"f": func() {}}.Value()
	require.Error(t, err)
	var read JSONB
	require.Error(t, read.Scan(42))
	require.Error(t, read.Scan("[1]"))
	require.Error(t, (*JSONB)(nil).Scan("{}"))
}
