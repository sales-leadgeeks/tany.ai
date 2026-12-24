package db_test

import (
	"os"
	"strings"
	"testing"
	"time"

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

// An installation from before tenants keeps all its data, under the first tenant.
func TestTenantsMigrationKeepsExistingData(t *testing.T) {
	dsn, dir := testdb.NewURL(t), testdb.MigrationsDir()
	require.NoError(t, db.RunMigrations(dir, dsn))
	_, _, err := db.MigrationVersion(dir, dsn)
	require.NoError(t, err)
	steps := stepsBack(t, dir, "202612240050")
	require.NoError(t, db.RollbackMigrations(dir, dsn, steps))
	database, err := db.Open(t.Context(), dsn, 2, 2, time.Minute)
	require.NoError(t, err)
	defer database.Close()
	database.MustExec(`INSERT INTO profile (name, email) VALUES ('Sari', 'sari@example.com')`)
	database.MustExec(`INSERT INTO users (email, password_hash) VALUES ('sari@example.com', 'x')`)
	database.MustExec(`INSERT INTO skills (name) VALUES ('Go')`)
	database.MustExec(`UPDATE knowledge_base_cache_version SET version = 41`)
	database.MustExec(`INSERT INTO embedding_config (key, value) VALUES ('personalization', '{"weight": 0.3}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`)

	require.NoError(t, db.RunMigrations(dir, dsn))
	var first struct {
		Name    string `db:"name"`
		Version int    `db:"knowledge_version"`
		Weight  string `db:"weight"`
		Rows    int    `db:"rows"`
	}
	require.NoError(t, database.Get(&first, `SELECT name, knowledge_version, personalization->>'weight' AS weight,
		(SELECT count(*) FROM skills s WHERE s.tenant_id = t.id) + (SELECT count(*) FROM users u WHERE u.tenant_id = t.id) + (SELECT count(*) FROM profile p WHERE p.tenant_id = t.id) AS rows
		FROM tenants t WHERE id = '00000000-0000-0000-0000-000000000001'`))
	require.Equal(t, "Sari", first.Name)
	require.Equal(t, 41, first.Version)
	require.Equal(t, "0.3", first.Weight)
	require.Equal(t, 3, first.Rows)

	// The previous version of the API does not know the column.
	database.MustExec(`INSERT INTO skills (name) VALUES ('SQL')`)
	// Going back keeps the first tenant only, and mixes nobody else's data into it.
	database.MustExec(`WITH t AS (INSERT INTO tenants (name) VALUES ('Budi') RETURNING id) INSERT INTO skills (name, tenant_id) SELECT 'Rust', id FROM t`)
	database.MustExec(`UPDATE tenants SET personalization = '{"weight": 0.9}' WHERE name = 'Sari'`)
	require.NoError(t, db.RollbackMigrations(dir, dsn, steps))
	var skills []string
	require.NoError(t, database.Select(&skills, `SELECT name FROM skills ORDER BY name`))
	require.Equal(t, []string{"Go", "SQL"}, skills)
	var weight string
	require.NoError(t, database.Get(&weight, `SELECT value->>'weight' FROM embedding_config WHERE key = 'personalization'`))
	require.Equal(t, "0.9", weight)
	require.NoError(t, db.RunMigrations(dir, dsn))
}

// stepsBack counts the migrations from the given one to the newest.
func stepsBack(t *testing.T, dir, version string) int {
	t.Helper()
	entries, err := os.ReadDir(dir)
	require.NoError(t, err)
	steps := 0
	for _, entry := range entries {
		if strings.HasSuffix(entry.Name(), ".up.sql") && entry.Name() >= version {
			steps++
		}
	}
	return steps
}
