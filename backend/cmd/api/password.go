package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/db"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

// resetPassword is for an admin who lost the password. Whoever can run it could
// change the database anyway. The password comes from standard input, so that it
// ends up in no process list and no shell history.
func resetPassword(args []string, stdin io.Reader) error {
	if len(args) != 1 {
		return errors.New("usage: api reset-password <email>, with the new password on standard input")
	}
	line, err := bufio.NewReader(stdin).ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return err
	}
	cfg, err := config.LoadDatabase()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	database, err := db.Open(ctx, cfg.PostgresURL, 2, 1, time.Minute)
	if err != nil {
		return err
	}
	defer func() { _ = database.Close() }()
	return setPassword(ctx, database, args[0], strings.TrimRight(line, "\r\n"))
}

// setPassword replaces the password, ends every session and lifts the lock that
// failed attempts put on the account.
func setPassword(ctx context.Context, database *sqlx.DB, email, password string) error {
	users := repos.NewUserRepository(database)
	user, _, err := users.GetByEmail(ctx, email)
	if errors.Is(err, repos.ErrNotFound) {
		return errors.New("there is no account with this email address")
	}
	if err != nil {
		return err
	}
	if problem := auth.ValidateNewPassword(password, user.Email); problem != "" {
		return fmt.Errorf("the password %s", problem)
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return err
	}
	if err := users.ChangePassword(ctx, user.ID, hash); err != nil {
		return err
	}
	return repos.NewLoginThrottle(database).Succeed(ctx, user.Email)
}
