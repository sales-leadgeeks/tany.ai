package db

import (
	"errors"
	"fmt"
	"path/filepath"
	"strconv"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/postgres"
	_ "github.com/golang-migrate/migrate/v4/source/file"
)

// RunMigrations applies every pending migration in dir. The dir can be either
// an absolute path or a path relative to the backend module root.
func RunMigrations(dir, databaseURL string) error {
	return withMigrator(dir, databaseURL, func(m *migrate.Migrate) error {
		return ignoreNoChange(m.Up())
	})
}

// RollbackMigrations reverts the last steps migrations.
func RollbackMigrations(dir, databaseURL string, steps int) error {
	if steps <= 0 {
		return errors.New("rollback steps must be greater than zero")
	}
	return withMigrator(dir, databaseURL, func(m *migrate.Migrate) error {
		return ignoreNoChange(m.Steps(-steps))
	})
}

// MigrationVersion reports the current schema version. A dirty version means a
// migration failed halfway and needs a manual repair.
func MigrationVersion(dir, databaseURL string) (version uint, dirty bool, err error) {
	err = withMigrator(dir, databaseURL, func(m *migrate.Migrate) error {
		version, dirty, err = m.Version()
		if errors.Is(err, migrate.ErrNilVersion) {
			return nil
		}
		return err
	})
	return version, dirty, err
}

// MigrateCommand implements cmd/migrate and returns the message to print.
func MigrateCommand(dir, databaseURL string, args []string) (string, error) {
	command := "up"
	if len(args) > 0 {
		command = args[0]
	}
	switch command {
	case "up":
		if err := RunMigrations(dir, databaseURL); err != nil {
			return "", err
		}
		return "database migrations applied", nil
	case "down":
		steps := 1
		if len(args) > 1 {
			parsed, err := strconv.Atoi(args[1])
			if err != nil {
				return "", fmt.Errorf("invalid step count %q", args[1])
			}
			steps = parsed
		}
		if err := RollbackMigrations(dir, databaseURL, steps); err != nil {
			return "", err
		}
		return fmt.Sprintf("rolled back %d migration(s)", steps), nil
	case "version":
		version, dirty, err := MigrationVersion(dir, databaseURL)
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("version=%d dirty=%t", version, dirty), nil
	case "force":
		if len(args) < 2 {
			return "", errors.New("force needs a version number")
		}
		version, err := strconv.Atoi(args[1])
		if err != nil {
			return "", fmt.Errorf("invalid version %q", args[1])
		}
		err = withMigrator(dir, databaseURL, func(m *migrate.Migrate) error { return m.Force(version) })
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("version set to %d", version), nil
	default:
		return "", fmt.Errorf("unknown command %q (use up, down, version or force)", command)
	}
}

func withMigrator(dir, databaseURL string, run func(*migrate.Migrate) error) error {
	absPath, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	m, err := migrate.New("file://"+absPath, databaseURL)
	if err != nil {
		return err
	}
	defer m.Close()
	return run(m)
}

func ignoreNoChange(err error) error {
	if errors.Is(err, migrate.ErrNoChange) {
		return nil
	}
	return err
}
