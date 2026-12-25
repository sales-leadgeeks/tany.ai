package seed

import (
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

func TestEveryFileIsNeeded(t *testing.T) {
	complete := fstest.MapFS{}
	for name, content := range map[string]string{
		"profile.json": `{}`, "skills.json": `[]`, "services.json": `[]`, "projects.json": `[]`, "leads.json": `[]`, "admin_user.json": `{}`,
	} {
		complete[name] = &fstest.MapFile{Data: []byte(content)}
	}
	_, err := loadSeedData(complete)
	require.NoError(t, err)
	for name, file := range complete {
		delete(complete, name)
		_, err := loadSeedData(complete)
		require.ErrorContains(t, err, name)
		complete[name] = &fstest.MapFile{Data: []byte(`{`)}
		_, err = loadSeedData(complete)
		require.ErrorContains(t, err, name)
		complete[name] = file
	}
}

// Half a set of sample data would be worse than none, and an account without a
// password of its own must never exist.
func TestSeedingIsAllOrNothing(t *testing.T) {
	db := testdb.New(t)
	t.Setenv("ADMIN_BOOTSTRAP_PASSWORD", "")
	require.ErrorContains(t, Seed(t.Context(), db), "ADMIN_BOOTSTRAP_PASSWORD is required")
	var rows int
	require.NoError(t, db.Get(&rows, `SELECT (SELECT COUNT(*) FROM services) + (SELECT COUNT(*) FROM users) + (SELECT COUNT(*) FROM profile)`))
	require.Zero(t, rows)

	t.Setenv("ADMIN_BOOTSTRAP_PASSWORD", "gunung laut merah 7")
	for _, table := range []string{"leads", "projects", "services", "skills", "profile"} {
		db.MustExec(`ALTER TABLE ` + table + ` RENAME TO missing`)
		require.Error(t, Seed(t.Context(), db), table)
		db.MustExec(`ALTER TABLE missing RENAME TO ` + table)
	}
	require.NoError(t, Seed(t.Context(), db))
	var name string
	require.NoError(t, db.Get(&name, `SELECT name FROM tenants`))
	var profile string
	require.NoError(t, db.Get(&profile, `SELECT name FROM profile`))
	require.Equal(t, profile, name)
	require.NoError(t, Seed(t.Context(), db), "seeding again changes nothing")
}
