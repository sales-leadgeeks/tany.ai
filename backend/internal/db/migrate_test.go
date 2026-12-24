package db_test

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/db"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestMigrationsRunUpDownUp(t *testing.T) {
	dsn := testdb.NewURL(t)
	dir := testdb.MigrationsDir()

	require.NoError(t, db.RunMigrations(dir, dsn))
	latest, dirty, err := db.MigrationVersion(dir, dsn)
	require.NoError(t, err)
	require.False(t, dirty)
	require.NotZero(t, latest)

	require.NoError(t, db.RollbackMigrations(dir, dsn, countMigrations(t, dir)))
	version, _, err := db.MigrationVersion(dir, dsn)
	require.NoError(t, err)
	require.Zero(t, version)

	require.NoError(t, db.RunMigrations(dir, dsn))
	version, _, err = db.MigrationVersion(dir, dsn)
	require.NoError(t, err)
	require.Equal(t, latest, version)
	require.NoError(t, db.RunMigrations(dir, dsn), "a second run must be a no-op")
}

func TestMigrateCommand(t *testing.T) {
	dsn := testdb.NewURL(t)
	dir := testdb.MigrationsDir()

	for _, step := range []struct {
		args []string
		want string
	}{
		{nil, "database migrations applied"},
		{[]string{"down", "2"}, "rolled back 2 migration(s)"},
		{[]string{"up"}, "database migrations applied"},
		{[]string{"version"}, "dirty=false"},
		{[]string{"force", "1"}, "version set to 1"},
	} {
		message, err := db.MigrateCommand(dir, dsn, step.args)
		require.NoError(t, err, step.args)
		require.Contains(t, message, step.want)
	}

	for _, args := range [][]string{{"sideways"}, {"down", "x"}, {"down", "0"}, {"force"}, {"force", "x"}} {
		_, err := db.MigrateCommand(dir, dsn, args)
		require.Error(t, err, args)
	}
}

func countMigrations(t *testing.T, dir string) int {
	t.Helper()
	entries, err := os.ReadDir(dir)
	require.NoError(t, err)
	count := 0
	for _, entry := range entries {
		if strings.HasSuffix(entry.Name(), ".up.sql") {
			count++
		}
	}
	return count
}
