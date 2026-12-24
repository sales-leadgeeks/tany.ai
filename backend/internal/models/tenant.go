package models

import (
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"
)

// Tenant is an owner with their own site in this installation.
type Tenant struct {
	ID   uuid.UUID `db:"id"`
	Name string    `db:"name"`
	// Domains are the hosts of the site, without a scheme.
	Domains pq.StringArray `db:"domains"`
	// Admins are the email addresses of the accounts that manage it.
	Admins    pq.StringArray `db:"admins"`
	CreatedAt time.Time      `db:"created_at"`
}
