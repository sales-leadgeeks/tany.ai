// Package tracing records where the time of a request goes, with OpenTelemetry.
// It is off until an OTLP endpoint is configured; every call here is then cheap
// and does nothing.
package tracing

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/trace"
)

const serviceName = "tanyai-api"

func tracer() trace.Tracer {
	return otel.Tracer("github.com/tanydotai/tanyai/backend/internal/tracing")
}

// Setup sends spans to the OTLP endpoint. The exporter, the sampler and the
// service name follow the standard OTEL_* environment variables. The returned
// function sends what is left.
func Setup(ctx context.Context) (shutdown func(context.Context) error, err error) {
	exporter, err := otlptracehttp.New(ctx)
	if err != nil {
		return nil, err
	}
	// Later options win, so the environment can replace the name.
	described, err := resource.New(ctx, resource.WithTelemetrySDK(),
		resource.WithAttributes(attribute.String("service.name", serviceName)), resource.WithFromEnv())
	if err != nil {
		return nil, err
	}
	return install(sdktrace.WithBatcher(exporter), sdktrace.WithResource(described)), nil
}

func install(options ...sdktrace.TracerProviderOption) (shutdown func(context.Context) error) {
	provider := sdktrace.NewTracerProvider(options...)
	otel.SetTracerProvider(provider)
	otel.SetTextMapPropagator(propagation.TraceContext{})
	return provider.Shutdown
}

// StartRequest begins the span of an inbound request, as part of the caller's
// trace if there is one. Call end with the route pattern and the status.
func StartRequest(ctx context.Context, header propagation.TextMapCarrier, method string) (_ context.Context, end func(route string, status int)) {
	ctx = otel.GetTextMapPropagator().Extract(ctx, header)
	ctx, span := tracer().Start(ctx, method, trace.WithSpanKind(trace.SpanKindServer))
	return ctx, func(route string, status int) {
		span.SetName(method + " " + route)
		span.SetAttributes(
			attribute.String("http.request.method", method),
			attribute.String("http.route", route),
			attribute.Int("http.response.status_code", status),
		)
		if status >= 500 {
			span.SetStatus(codes.Error, "")
		}
		span.End()
	}
}

// Start begins a span for work of our own. Call end with its error.
func Start(ctx context.Context, name string, attributes ...attribute.KeyValue) (_ context.Context, end func(error)) {
	ctx, span := tracer().Start(ctx, name, trace.WithAttributes(attributes...))
	return ctx, func(err error) { finish(span, err) }
}

// Record adds a call that has already finished.
func Record(ctx context.Context, name string, duration time.Duration, err error, attributes ...attribute.KeyValue) {
	_, span := tracer().Start(ctx, name, trace.WithSpanKind(trace.SpanKindClient),
		trace.WithTimestamp(time.Now().Add(-duration)), trace.WithAttributes(attributes...))
	finish(span, err)
}

func finish(span trace.Span, err error) {
	if err != nil {
		// The kind of error only: messages can quote what a visitor wrote.
		span.SetStatus(codes.Error, errorKind(err))
	}
	span.End()
}

func errorKind(err error) string {
	var database *pgconn.PgError
	switch {
	case errors.As(err, &database):
		return "SQLSTATE " + database.Code
	case errors.Is(err, context.Canceled):
		return "cancelled"
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	default:
		return "failed"
	}
}

// Queries records database queries that belong to a traced request or job. The
// statements have placeholders in place of values.
type Queries struct{}

var _ pgx.QueryTracer = Queries{}

// TraceQueryStart implements pgx.QueryTracer.
func (Queries) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	if !trace.SpanFromContext(ctx).IsRecording() {
		return ctx
	}
	statement := strings.Join(strings.Fields(data.SQL), " ")
	operation, _, _ := strings.Cut(statement, " ")
	ctx, span := tracer().Start(ctx, "postgres "+strings.ToUpper(operation), trace.WithSpanKind(trace.SpanKindClient), trace.WithAttributes(
		attribute.String("db.system.name", "postgresql"),
		attribute.String("db.query.text", statement),
	))
	return context.WithValue(ctx, querySpan{}, span)
}

// TraceQueryEnd implements pgx.QueryTracer.
func (Queries) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryEndData) {
	if span, ok := ctx.Value(querySpan{}).(trace.Span); ok {
		finish(span, data.Err)
	}
}

type querySpan struct{}
