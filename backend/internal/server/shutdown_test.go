package server

import (
	"bufio"
	"context"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/jobs"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// start runs a complete server on a free port. stop asks it to shut down and
// returns a channel with the result.
func start(t *testing.T, timeout time.Duration, routes func(*Server)) (address string, server *Server, stop func() <-chan error) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	database := testdb.New(t) // before testConfig, which replaces POSTGRES_URL
	cfg := testConfig(t)
	cfg.ShutdownTimeout = timeout
	server, err := New(database, cfg)
	require.NoError(t, err)
	routes(server)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)

	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	done := make(chan error, 1)
	go func() { done <- server.serve(ctx, listener) }()
	return "http://" + listener.Addr().String(), server, func() <-chan error { cancel(); return done }
}

func TestShutdownLetsAnswersAndJobsFinish(t *testing.T) {
	streaming, finish := make(chan struct{}), make(chan struct{})
	address, server, stop := start(t, 10*time.Second, func(s *Server) {
		s.engine.GET("/stream", func(c *gin.Context) {
			_, _ = c.Writer.WriteString("first\n")
			c.Writer.Flush()
			close(streaming)
			<-finish
			_, _ = c.Writer.WriteString("last\n")
		})
	})

	response, err := http.Get(address + "/stream")
	require.NoError(t, err)
	defer response.Body.Close()
	<-streaming
	jobStarted := make(chan struct{})
	job, err := server.jobs.Submit(context.Background(), jobs.KindReindex, func(context.Context) (any, error) {
		close(jobStarted)
		<-finish
		return "done", nil
	})
	require.NoError(t, err)
	<-jobStarted

	stopped := stop()
	require.Eventually(t, func() bool {
		_, err := http.Get(address + "/livez")
		return err != nil
	}, 2*time.Second, 10*time.Millisecond, "new connections are refused")
	select {
	case <-stopped:
		t.Fatal("stopped while an answer was being streamed")
	case <-time.After(100 * time.Millisecond):
	}

	close(finish)
	lines := bufio.NewScanner(response.Body)
	var got []string
	for lines.Scan() {
		got = append(got, lines.Text())
	}
	require.Equal(t, []string{"first", "last"}, got)
	require.NoError(t, <-stopped)
	result, err := server.jobs.Get(context.Background(), job.ID)
	require.NoError(t, err)
	require.Equal(t, jobs.StatusSucceeded, result.Status)
}

func TestShutdownCutsOffWhatTakesTooLong(t *testing.T) {
	cancelled := make(chan struct{})
	address, _, stop := start(t, 100*time.Millisecond, func(s *Server) {
		s.engine.GET("/stream", func(c *gin.Context) {
			c.Writer.Flush()
			<-c.Request.Context().Done()
			close(cancelled) // the handler gets a chance to store what it has
		})
	})
	response, err := http.Get(address + "/stream")
	require.NoError(t, err)
	defer response.Body.Close()

	begin := time.Now()
	require.NoError(t, <-stop())
	<-cancelled
	require.Less(t, time.Since(begin), 5*time.Second)
}

func TestReadinessFailsWhileStopping(t *testing.T) {
	address, server, stop := start(t, time.Second, func(*Server) {})
	get := func() int {
		response, err := http.Get(address + "/readyz")
		require.NoError(t, err)
		defer response.Body.Close()
		return response.StatusCode
	}
	require.Equal(t, http.StatusOK, get())
	server.health.Drain()
	require.Equal(t, http.StatusServiceUnavailable, get())
	require.NoError(t, <-stop())
}
