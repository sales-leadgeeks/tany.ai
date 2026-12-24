package tracing

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/propagation"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace/noop"
)

func record(t *testing.T) *tracetest.SpanRecorder {
	recorder := tracetest.NewSpanRecorder()
	shutdown := install(sdktrace.WithSpanProcessor(recorder))
	t.Cleanup(func() {
		require.NoError(t, shutdown(context.Background()))
		otel.SetTracerProvider(noop.NewTracerProvider())
	})
	return recorder
}

func query(ctx context.Context, statement string, err error) {
	var queries Queries
	queries.TraceQueryEnd(queries.TraceQueryStart(ctx, nil, pgx.TraceQueryStartData{SQL: statement, Args: []any{"sari@example.com"}}), nil, pgx.TraceQueryEndData{Err: err})
}

func TestARequestAndItsWorkAreOneTrace(t *testing.T) {
	spans := record(t)
	header := propagation.HeaderCarrier(http.Header{"Traceparent": {"00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01"}})
	ctx, end := StartRequest(t.Context(), header, "POST")
	query(ctx, "SELECT *\n\t FROM leads WHERE email = $1", nil)
	query(ctx, "INSERT INTO leads", &pgconn.PgError{Code: "23505", Message: "sari@example.com"})
	Record(ctx, "ai chat openai", time.Second, errors.New("rejected: sari@example.com"), attribute.String("gen_ai.request.model", "m"))
	end("/api/v1/leads", 500)
	query(t.Context(), "SELECT 1", nil) // a health check is not worth a trace

	ended := spans.Ended()
	require.Len(t, ended, 4)
	names := make([]string, 0, len(ended))
	for _, span := range ended {
		names = append(names, span.Name())
		require.Equal(t, "0af7651916cd43dd8448eb211c80319c", span.SpanContext().TraceID().String())
		require.NotContains(t, span.Status().Description, "sari")
		for _, attr := range span.Attributes() {
			require.NotContains(t, attr.Value.AsString(), "sari")
		}
	}
	require.Equal(t, []string{"postgres SELECT", "postgres INSERT", "ai chat openai", "POST /api/v1/leads"}, names)
	require.Contains(t, ended[0].Attributes(), attribute.String("db.query.text", "SELECT * FROM leads WHERE email = $1"))
	require.Equal(t, sdktrace.Status{Code: codes.Error, Description: "SQLSTATE 23505"}, ended[1].Status())
	require.GreaterOrEqual(t, ended[2].EndTime().Sub(ended[2].StartTime()), time.Second)
	require.Equal(t, codes.Error, ended[3].Status().Code)
}

func TestTracingIsOffByDefault(t *testing.T) {
	ctx, end := StartRequest(t.Context(), propagation.HeaderCarrier{}, "GET")
	query(ctx, "SELECT 1", nil)
	end("/", 200)
	ctx, done := Start(ctx, "job")
	require.NotNil(t, ctx)
	done(nil)
}
