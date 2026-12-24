// Package csvexport writes CSV files that are safe to open in a spreadsheet.
package csvexport

import (
	"encoding/csv"
	"io"
	"strings"
	"time"
)

// Writer streams rows. Text cells that a spreadsheet would run as a formula are
// prefixed with an apostrophe, which shows them literally.
type Writer struct {
	csv *csv.Writer
}

// New writes the header row. The leading byte-order mark makes Excel read the
// file as UTF-8.
func New(w io.Writer, header ...string) (*Writer, error) {
	if _, err := io.WriteString(w, "\ufeff"); err != nil {
		return nil, err
	}
	writer := &Writer{csv: csv.NewWriter(w)}
	return writer, writer.csv.Write(header)
}

// Row writes one record.
func (w *Writer) Row(cells ...string) error {
	safe := make([]string, len(cells))
	for i, cell := range cells {
		safe[i] = escapeFormula(cell)
	}
	return w.csv.Write(safe)
}

// Close flushes the file. When the source failed after the download began, the
// status code is already sent, so the file itself has to say it is incomplete.
func (w *Writer) Close(sourceErr error) error {
	if sourceErr != nil {
		_ = w.csv.Write([]string{"ERROR: this export is incomplete, please download it again"})
	}
	w.csv.Flush()
	return w.csv.Error()
}

// Time formats a timestamp in UTC in a form spreadsheets parse as a date.
func Time(t time.Time) string {
	return t.UTC().Format("2006-01-02 15:04:05")
}

func escapeFormula(cell string) string {
	trimmed := strings.TrimLeft(cell, " ")
	if trimmed == "" {
		return cell
	}
	first := []rune(trimmed)[0]
	if strings.ContainsRune("=+-@\t\r\n＝＋－＠", first) {
		return "'" + cell
	}
	return cell
}
