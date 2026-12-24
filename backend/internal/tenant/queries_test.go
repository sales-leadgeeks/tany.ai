package tenant_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/testdb"
)

// These work on every tenant on purpose.
var installationWide = map[string]string{
	"retention":            "one policy for the whole installation",
	"seed":                 "fills the default tenant, which the columns default to",
	"repos/tenant_repo.go": "manages the tenants themselves",
	"repos/user_repo.go":   "an email address belongs to one account, and the account decides the tenant",
}

// Every SQL statement in the code that touches a tenant's data names the tenant.
// The list of tables comes from the database, so a new table is covered as soon as
// it has the column.
func TestEveryQueryNamesTheTenant(t *testing.T) {
	db := testdb.New(t)
	var tables []string
	require.NoError(t, db.Select(&tables, `SELECT table_name FROM information_schema.columns WHERE column_name = 'tenant_id' AND table_schema = 'public'`))
	require.Greater(t, len(tables), 10)
	touches := regexp.MustCompile(`(?i)\b(FROM|INTO|UPDATE|JOIN)\s+(` + strings.Join(tables, "|") + `)\b`)

	checked := 0
	require.NoError(t, filepath.WalkDir("..", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		relative := filepath.ToSlash(strings.TrimPrefix(path, "../"))
		if installationWide[relative] != "" || installationWide[filepath.Dir(relative)] != "" {
			return nil
		}
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, 0)
		if err != nil {
			return err
		}
		ast.Inspect(file, func(node ast.Node) bool {
			literal, ok := node.(*ast.BasicLit)
			if !ok || literal.Kind != token.STRING {
				return true
			}
			text, err := strconv.Unquote(literal.Value)
			require.NoError(t, err)
			if touches.MatchString(text) {
				checked++
				require.Contains(t, text, "tenant_id", "%s: %s", relative, text)
			}
			return true
		})
		return nil
	}))
	require.Greater(t, checked, 40)
}
