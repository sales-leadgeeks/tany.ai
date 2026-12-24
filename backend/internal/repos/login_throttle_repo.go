package repos

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
)

// LoginThrottle slows down password guessing against one account, wherever the
// attempts come from. After freeAttempts wrong passwords in a row every further
// one doubles the wait, up to maxLock. The cap matters: anyone who knows the
// address can lock an account, so a lock must never last long.
type LoginThrottle struct {
	db *sqlx.DB
}

// NewLoginThrottle constructs a database-backed LoginThrottle.
func NewLoginThrottle(db *sqlx.DB) *LoginThrottle {
	return &LoginThrottle{db: db}
}

const (
	freeAttempts   = 5
	firstLock      = 30 * time.Second
	maxLock        = 15 * time.Minute
	forgetAttempts = time.Hour
)

// Begin counts an attempt before the password is checked, so parallel guesses
// cannot slip through. It returns how long to wait when the account is locked,
// and 0 when the attempt may go ahead.
func (t *LoginThrottle) Begin(ctx context.Context, email string) (time.Duration, error) {
	const claim = `INSERT INTO login_throttle AS t (account_hash, attempts, last_attempt_at)
VALUES ($1, 1, NOW())
ON CONFLICT (account_hash) DO UPDATE SET
    attempts = CASE WHEN t.last_attempt_at < NOW() - make_interval(secs => $2) THEN 1 ELSE t.attempts + 1 END,
    last_attempt_at = NOW(),
    locked_until = CASE
        WHEN t.last_attempt_at < NOW() - make_interval(secs => $2) OR t.attempts + 1 < $3 THEN NULL
        ELSE NOW() + make_interval(secs => LEAST($5, $4 * power(2, LEAST(t.attempts + 1 - $3, 20))))
    END
WHERE t.locked_until IS NULL OR t.locked_until <= NOW()
RETURNING attempts`

	account := accountHash(email)
	var attempts int
	err := t.db.GetContext(ctx, &attempts, claim, account,
		forgetAttempts.Seconds(), freeAttempts, firstLock.Seconds(), maxLock.Seconds())
	if err = notFoundOr(err); !errors.Is(err, ErrNotFound) {
		return 0, err
	}

	var seconds float64
	err = t.db.GetContext(ctx, &seconds, `SELECT GREATEST(1, EXTRACT(EPOCH FROM locked_until - NOW()))::float8 FROM login_throttle WHERE account_hash = $1`, account)
	return time.Duration(seconds * float64(time.Second)), err
}

// Succeed forgets the failed attempts of an account.
func (t *LoginThrottle) Succeed(ctx context.Context, email string) error {
	_, err := t.db.ExecContext(ctx, `DELETE FROM login_throttle WHERE account_hash = $1`, accountHash(email))
	return err
}

func accountHash(email string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(email))))
	return hex.EncodeToString(sum[:])
}
