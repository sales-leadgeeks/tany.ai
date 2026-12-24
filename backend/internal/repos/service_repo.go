package repos

import (
	"context"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// ServiceRepository defines CRUD behaviour for services.
type ServiceRepository interface {
	List(ctx context.Context, params ListParams) ([]models.Service, int64, error)
	Create(ctx context.Context, service models.Service) (models.Service, error)
	Update(ctx context.Context, service models.Service) (models.Service, error)
	Delete(ctx context.Context, id uuid.UUID) error
	Reorder(ctx context.Context, pairs []models.Service) error
	Toggle(ctx context.Context, id uuid.UUID, desired *bool) (models.Service, error)
}

// ServiceLookupRepository is implemented by repositories that can load an
// existing service before applying an update.
type ServiceLookupRepository interface {
	Get(ctx context.Context, id uuid.UUID) (models.Service, error)
}

// ServiceOrderRepository supplies the next order for a newly created service.
type ServiceOrderRepository interface {
	NextOrder(ctx context.Context) (int, error)
}

const serviceColumns = `id, name, description, price_min, price_max, currency, duration_label, is_active, "order"`

// NewServiceRepository constructs SQL-backed service repository.
func NewServiceRepository(db *sqlx.DB) ServiceRepository {
	return &serviceRepository{orderedTable[models.Service]{db: db, name: "services", columns: serviceColumns, sortable: map[string]string{
		"order": `"order"`,
		"name":  "name",
	}}}
}

type serviceRepository struct{ orderedTable[models.Service] }

func (r *serviceRepository) Create(ctx context.Context, s models.Service) (models.Service, error) {
	return r.one(ctx, `INSERT INTO services (tenant_id, name, description, price_min, price_max, currency, duration_label, is_active, "order")
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING `+serviceColumns,
		tenant.ID(ctx), s.Name, s.Description, s.PriceMin, s.PriceMax, s.Currency, s.DurationLabel, s.IsActive, s.Order)
}

func (r *serviceRepository) Update(ctx context.Context, s models.Service) (models.Service, error) {
	return r.one(ctx, `UPDATE services SET
    name = $3, description = $4, price_min = $5, price_max = $6, currency = $7, duration_label = $8, is_active = $9, "order" = $10
WHERE id = $1 AND tenant_id = $2
RETURNING `+serviceColumns,
		s.ID, tenant.ID(ctx), s.Name, s.Description, s.PriceMin, s.PriceMax, s.Currency, s.DurationLabel, s.IsActive, s.Order)
}

func (r *serviceRepository) Reorder(ctx context.Context, services []models.Service) error {
	positions := make([]position, len(services))
	for i, service := range services {
		positions[i] = position{service.ID, service.Order}
	}
	return r.reorder(ctx, positions)
}

// Toggle shows or hides a service. Without a desired state it changes the current one.
func (r *serviceRepository) Toggle(ctx context.Context, id uuid.UUID, desired *bool) (models.Service, error) {
	return r.one(ctx, `UPDATE services SET is_active = COALESCE($3, NOT is_active) WHERE id = $1 AND tenant_id = $2 RETURNING `+serviceColumns,
		id, tenant.ID(ctx), desired)
}
