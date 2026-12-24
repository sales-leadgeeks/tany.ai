// Package logging writes structured logs: one JSON object per line, with the
// request it belongs to and without personal data.
package logging

import (
	"context"
	"io"
	"log/slog"
	"regexp"

	"github.com/tanydotai/tanyai/backend/internal/requestid"
	"go.opentelemetry.io/otel/trace"
)

// New returns a logger that adds the request ID found in the context, which is
// why callers use slog.InfoContext and friends.
func New(w io.Writer, level slog.Leveler) *slog.Logger {
	return slog.New(handler{slog.NewJSONHandler(w, &slog.HandlerOptions{AddSource: true, Level: level, ReplaceAttr: redactAttr})})
}

type handler struct{ slog.Handler }

func (h handler) Handle(ctx context.Context, record slog.Record) error {
	if id := requestid.FromContext(ctx); id != "" {
		record.AddAttrs(slog.String("request_id", id))
	}
	if span := trace.SpanContextFromContext(ctx); span.IsSampled() {
		record.AddAttrs(slog.String("trace_id", span.TraceID().String()))
	}
	return h.Handler.Handle(ctx, record)
}

func (h handler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return handler{h.Handler.WithAttrs(attrs)}
}

func (h handler) WithGroup(name string) slog.Handler { return handler{h.Handler.WithGroup(name)} }

// Everything that is logged on purpose is free of personal data and secrets.
// Error messages of other software are not under our control, so what looks like
// either is replaced.
var patterns = []struct {
	find    *regexp.Regexp
	replace string
}{
	{regexp.MustCompile(`://[^/\s:@]*:[^/\s@]+@`), "://[credentials]@"},
	{regexp.MustCompile(`(?i)\bbearer\s+[\w.~+/=-]+`), "Bearer [token]"},
	{regexp.MustCompile(`\beyJ[\w-]+\.[\w-]+\.[\w-]*`), "[token]"},
	{regexp.MustCompile(`\b(?:sk|rk|pk)-[\w-]{12,}|\bAIza[\w-]{20,}|\bAKIA[A-Z0-9]{12,}`), "[key]"},
	{regexp.MustCompile(`[\w.%+-]+@[\w-]+(?:\.[\w-]+)+`), "[email]"},
	// International numbers, and Indonesian mobile numbers without a country code.
	{regexp.MustCompile(`\+\d{1,3}[\s.-]?\d(?:[\s.-]?\d){6,12}\b|\b08\d{2}(?:[\s.-]?\d){6,9}\b`), "[phone]"},
}

// Redact replaces credentials, email addresses and phone numbers in a text.
func Redact(text string) string {
	for _, pattern := range patterns {
		text = pattern.find.ReplaceAllString(text, pattern.replace)
	}
	return text
}

func redactAttr(_ []string, attr slog.Attr) slog.Attr {
	switch attr.Value.Kind() {
	case slog.KindString:
		attr.Value = slog.StringValue(Redact(attr.Value.String()))
	case slog.KindAny:
		if err, ok := attr.Value.Any().(error); ok {
			attr.Value = slog.StringValue(Redact(err.Error()))
		}
	}
	return attr
}
