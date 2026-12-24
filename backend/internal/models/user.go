package models

import (
	"time"

	"github.com/google/uuid"
)

// User represents an application user account.
type User struct {
	ID           uuid.UUID `db:"id"`
	TenantID     uuid.UUID `db:"tenant_id"`
	Email        string    `db:"email"`
	PasswordHash string    `db:"password_hash"`
	Name         *string   `db:"name"`
	// SessionVersion must match the version in an access token.
	SessionVersion int       `db:"session_version"`
	CreatedAt      time.Time `db:"created_at"`
	UpdatedAt      time.Time `db:"updated_at"`
}

// RefreshToken represents a persisted refresh token record.
type RefreshToken struct {
	ID        uuid.UUID `db:"id"`
	UserID    uuid.UUID `db:"user_id"`
	TokenHash string    `db:"token_hash"`
	ExpiresAt time.Time `db:"expires_at"`
	Revoked   bool      `db:"revoked"`
	CreatedAt time.Time `db:"created_at"`
	// FamilyID groups the tokens that came from one sign-in.
	FamilyID uuid.UUID `db:"family_id"`
	// SessionStartedAt is when the family's sign-in happened.
	SessionStartedAt time.Time `db:"session_started_at"`
	// RotatedAt is set when the token was exchanged for a newer one.
	RotatedAt *time.Time `db:"rotated_at"`
}
