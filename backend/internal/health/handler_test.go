package health

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type healthPingerFunc func(context.Context) error

func (f healthPingerFunc) PingContext(ctx context.Context) error {
	return f(ctx)
}

func TestHandleLivenessSucceedsWithoutCheckingDatabase(t *testing.T) {
	gin.SetMode(gin.TestMode)

	pingCalled := false
	handler := NewHandler(healthPingerFunc(func(context.Context) error {
		pingCalled = true
		return errors.New("database is unavailable")
	}), NewMonitor())
	router := gin.New()
	router.GET("/livez", handler.Live)

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/livez", nil)
	router.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	require.JSONEq(t, `{"status":"ok"}`, recorder.Body.String())
	require.False(t, pingCalled)
}

func TestHandleReadinessSucceedsWhenDatabasePingSucceeds(t *testing.T) {
	gin.SetMode(gin.TestMode)

	var pingContext context.Context
	handler := NewHandler(healthPingerFunc(func(ctx context.Context) error {
		pingContext = ctx
		return nil
	}), NewMonitor())
	router := gin.New()
	router.GET("/readyz", handler.Ready)

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	router.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	require.JSONEq(t, `{"status":"ok","database":{"status":"ok"}}`, recorder.Body.String())
	deadline, ok := pingContext.Deadline()
	require.True(t, ok, "readiness database ping must have a deadline")
	require.WithinDuration(t, time.Now().Add(databasePingTimeout), deadline, 100*time.Millisecond)
}

func TestHandleReadinessReturnsUnavailableWithoutDatabaseErrorDetails(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const rawDatabaseError = "dial tcp 10.0.0.4:5432: password=do-not-expose"
	handler := NewHandler(healthPingerFunc(func(context.Context) error {
		return errors.New(rawDatabaseError)
	}), NewMonitor())
	router := gin.New()
	router.GET("/readyz", handler.Ready)

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	router.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusServiceUnavailable, recorder.Code)
	require.JSONEq(t, `{"status":"error","database":{"status":"error"}}`, recorder.Body.String())
	require.NotContains(t, recorder.Body.String(), rawDatabaseError)
}

func TestReadinessReportsOtherDependenciesWithoutLeavingRotation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	synctest.Test(t, func(t *testing.T) {
		var pings, checks atomic.Int32
		var working atomic.Bool
		monitor := NewMonitor(
			Check{Name: "storage", Run: func(context.Context) error {
				checks.Add(1)
				if working.Load() {
					return nil
				}
				return errors.New("dial tcp 10.0.0.9:443: connection refused")
			}},
			Check{Name: "ai", Run: func(context.Context) error { return ErrUnknown }},
		)
		handler := NewHandler(healthPingerFunc(func(context.Context) error { pings.Add(1); return nil }), monitor)
		router := gin.New()
		router.GET("/readyz", handler.Ready)
		probe := func() (int, string) {
			recorder := httptest.NewRecorder()
			router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/readyz", nil))
			return recorder.Code, recorder.Body.String()
		}

		code, body := probe()
		require.Equal(t, http.StatusOK, code)
		require.JSONEq(t, `{"status":"ok","database":{"status":"ok"},"storage":{"status":"unknown"},"ai":{"status":"unknown"}}`, body)

		ctx, stop := context.WithCancel(t.Context())
		go monitor.Run(ctx)
		synctest.Wait()
		for range 20 {
			code, body = probe()
		}
		require.Equal(t, http.StatusOK, code)
		require.JSONEq(t, `{"status":"degraded","database":{"status":"ok"},"storage":{"status":"error"},"ai":{"status":"unknown"}}`, body)
		require.EqualValues(t, 1, checks.Load(), "probes do not reach the storage service")
		require.EqualValues(t, 1, pings.Load(), "a flood of probes reaches the database once")

		working.Store(true)
		time.Sleep(recheckInterval + time.Millisecond)
		synctest.Wait()
		_, body = probe()
		require.Contains(t, body, `"status":"ok","storage":{"status":"ok"}`)
		require.EqualValues(t, 2, checks.Load())
		require.EqualValues(t, 2, pings.Load())
		time.Sleep(checkInterval - time.Second)
		require.EqualValues(t, 2, checks.Load(), "a working service is left alone longer")

		stop()
		synctest.Wait()
		handler.Drain()
		code, body = probe()
		require.Equal(t, http.StatusServiceUnavailable, code)
		require.JSONEq(t, `{"status":"stopping"}`, body)
	})
}
