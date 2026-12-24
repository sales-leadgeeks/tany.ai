package csvexport

import (
	"bytes"
	"encoding/csv"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestWriterRoundTripsText(t *testing.T) {
	var buf bytes.Buffer
	w, err := New(&buf, "name", "message")
	require.NoError(t, err)
	rows := [][]string{
		{"Siti Nurhaliza", "Baris satu\nBaris \"dua\", koma"},
		{"界", "0"},
		{"", "00812"},
	}
	for _, row := range rows {
		require.NoError(t, w.Row(row...))
	}
	require.NoError(t, w.Close(nil))

	require.True(t, strings.HasPrefix(buf.String(), "\ufeff"), "Excel needs the byte-order mark")
	parsed, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(buf.String(), "\ufeff"))).ReadAll()
	require.NoError(t, err)
	require.Equal(t, append([][]string{{"name", "message"}}, rows...), parsed)
}

func TestEscapeFormula(t *testing.T) {
	for _, dangerous := range []string{`=HYPERLINK("http://x","y")`, "+1", "-1+1", "@SUM(A1)", "\t=1", "\r=1", "  =1", "＝1"} {
		require.Equal(t, "'"+dangerous, escapeFormula(dangerous))
	}
	for _, safe := range []string{"", "  ", "a=b", "siti@example.com", "100", "'quoted"} {
		require.Equal(t, safe, escapeFormula(safe))
	}
}

func TestCloseMarksAnIncompleteFile(t *testing.T) {
	var buf bytes.Buffer
	w, err := New(&buf, "id")
	require.NoError(t, err)
	require.NoError(t, w.Close(errors.New("connection lost")))
	require.Contains(t, buf.String(), "ERROR: this export is incomplete")
}

func TestTimeUsesUTC(t *testing.T) {
	jakarta := time.FixedZone("WIB", 7*60*60)
	require.Equal(t, "2026-12-31 18:30:00", Time(time.Date(2027, 1, 1, 1, 30, 0, 0, jakarta)))
}
