package repos

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

var (
	// ErrDomainTaken means that a domain already belongs to another tenant.
	ErrDomainTaken = errors.New("domain already in use")
	// ErrEmailTaken means that an account with this email address exists.
	ErrEmailTaken = errors.New("email address already in use")
)

// TenantRepository manages the tenants of the installation. Unlike the other
// repositories it is not limited to the tenant of the context.
type TenantRepository interface {
	List(ctx context.Context) ([]models.Tenant, error)
	// Create stores a tenant with an empty profile and its first admin.
	Create(ctx context.Context, tenant models.Tenant, admin models.User) (models.Tenant, error)
	// Update changes the name and the domains.
	Update(ctx context.Context, tenant models.Tenant) (models.Tenant, error)
	// Delete removes the tenant with everything that belongs to it.
	Delete(ctx context.Context, id uuid.UUID) error
}

// NewTenantRepository constructs a SQL-backed repository.
func NewTenantRepository(db *sqlx.DB) TenantRepository {
	return &tenantRepository{db: db}
}

type tenantRepository struct {
	db *sqlx.DB
}

const selectTenants = `SELECT t.id, t.name, t.created_at,
	ARRAY(SELECT d.domain FROM tenant_domains d WHERE d.tenant_id = t.id ORDER BY d.domain) AS domains,
	ARRAY(SELECT u.email FROM users u WHERE u.tenant_id = t.id ORDER BY u.created_at, u.email) AS admins
FROM tenants t`

func (r *tenantRepository) List(ctx context.Context) ([]models.Tenant, error) {
	tenants := []models.Tenant{}
	err := r.db.SelectContext(ctx, &tenants, selectTenants+` ORDER BY t.created_at, t.id`)
	return tenants, err
}

func (r *tenantRepository) Create(ctx context.Context, created models.Tenant, admin models.User) (models.Tenant, error) {
	created.ID = uuid.New()
	return r.change(ctx, created.ID, func(tx *sqlx.Tx) error {
		if _, err := tx.ExecContext(ctx, `INSERT INTO tenants (id, name) VALUES ($1, $2)`, created.ID, created.Name); err != nil {
			return err
		}
		if err := setDomains(ctx, tx, created.ID, created.Domains); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO profile (tenant_id, name) VALUES ($1, $2)`, created.ID, created.Name); err != nil {
			return err
		}
		// Older accounts can have capital letters, which the unique index tells apart.
		var taken bool
		if err := tx.GetContext(ctx, &taken, `SELECT EXISTS (SELECT 1 FROM users WHERE LOWER(email) = LOWER($1))`, admin.Email); err != nil {
			return err
		}
		if taken {
			return ErrEmailTaken
		}
		user := uuid.New()
		if _, err := tx.ExecContext(ctx, `INSERT INTO users (id, tenant_id, email, password_hash) VALUES ($1, $2, LOWER($3), $4)`,
			user, created.ID, admin.Email, admin.PasswordHash); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)`, user, auth.RoleTenantAdmin)
		return err
	})
}

func (r *tenantRepository) Update(ctx context.Context, changed models.Tenant) (models.Tenant, error) {
	return r.change(ctx, changed.ID, func(tx *sqlx.Tx) error {
		if err := execOne(ctx, tx, `UPDATE tenants SET name = $2, updated_at = NOW() WHERE id = $1`, changed.ID, changed.Name); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM tenant_domains WHERE tenant_id = $1`, changed.ID); err != nil {
			return err
		}
		return setDomains(ctx, tx, changed.ID, changed.Domains)
	})
}

func (r *tenantRepository) Delete(ctx context.Context, id uuid.UUID) error {
	return execOne(ctx, r.db, `DELETE FROM tenants WHERE id = $1`, id)
}

func setDomains(ctx context.Context, tx *sqlx.Tx, id uuid.UUID, domains []string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO tenant_domains (tenant_id, domain) SELECT $1, UNNEST($2::text[])`, id, pq.Array(domains))
	return err
}

// change runs one transaction and returns the tenant as it is afterwards.
func (r *tenantRepository) change(ctx context.Context, id uuid.UUID, work func(*sqlx.Tx) error) (models.Tenant, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return models.Tenant{}, err
	}
	defer func() { _ = tx.Rollback() }()
	if err := work(tx); err != nil {
		var conflict *pgconn.PgError
		if errors.As(err, &conflict) && conflict.Code == "23505" {
			switch conflict.ConstraintName {
			case "tenant_domains_pkey":
				return models.Tenant{}, ErrDomainTaken
			case "users_email_key":
				return models.Tenant{}, ErrEmailTaken
			}
		}
		return models.Tenant{}, err
	}
	var result models.Tenant
	if err := tx.GetContext(ctx, &result, selectTenants+` WHERE t.id = $1`, id); err != nil {
		return models.Tenant{}, err
	}
	return result, tx.Commit()
}
