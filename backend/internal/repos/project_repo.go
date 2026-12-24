package repos

import (
	"context"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// ProjectRepository defines DB operations for projects.
type ProjectRepository interface {
	List(ctx context.Context, params ListParams) ([]models.Project, int64, error)
	Create(ctx context.Context, project models.Project) (models.Project, error)
	Update(ctx context.Context, project models.Project) (models.Project, error)
	Delete(ctx context.Context, id uuid.UUID) error
	Reorder(ctx context.Context, pairs []models.Project) error
	SetFeatured(ctx context.Context, id uuid.UUID, featured bool) (models.Project, error)
}

// ProjectLookupRepository is implemented by repositories that can load an
// existing project before applying an update.
type ProjectLookupRepository interface {
	Get(ctx context.Context, id uuid.UUID) (models.Project, error)
}

// ProjectOrderRepository supplies the next order for a newly created project.
type ProjectOrderRepository interface {
	NextOrder(ctx context.Context) (int, error)
}

const projectColumns = `id, title, description, tech_stack, image_url, project_url, category, duration_label, price_label, budget_label, "order", is_featured`

// NewProjectRepository constructs SQL-backed project repository.
func NewProjectRepository(db *sqlx.DB) ProjectRepository {
	return &projectRepository{orderedTable[models.Project]{db: db, name: "projects", columns: projectColumns, sortable: map[string]string{
		"order":       `"order"`,
		"title":       "title",
		"is_featured": "is_featured",
	}}}
}

type projectRepository struct{ orderedTable[models.Project] }

func (r *projectRepository) Create(ctx context.Context, p models.Project) (models.Project, error) {
	return r.one(ctx, `INSERT INTO projects (tenant_id, title, description, tech_stack, image_url, project_url, category, duration_label, price_label, budget_label, "order", is_featured)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
RETURNING `+projectColumns,
		tenant.ID(ctx), p.Title, p.Description, p.TechStack, p.ImageURL, p.ProjectURL, p.Category, p.DurationLabel, p.PriceLabel, p.BudgetLabel, p.Order, p.IsFeatured)
}

func (r *projectRepository) Update(ctx context.Context, p models.Project) (models.Project, error) {
	return r.one(ctx, `UPDATE projects SET
    title = $3, description = $4, tech_stack = $5, image_url = $6, project_url = $7, category = $8,
    duration_label = $9, price_label = $10, budget_label = $11, "order" = $12, is_featured = $13
WHERE id = $1 AND tenant_id = $2
RETURNING `+projectColumns,
		p.ID, tenant.ID(ctx), p.Title, p.Description, p.TechStack, p.ImageURL, p.ProjectURL, p.Category, p.DurationLabel, p.PriceLabel, p.BudgetLabel, p.Order, p.IsFeatured)
}

func (r *projectRepository) Reorder(ctx context.Context, projects []models.Project) error {
	positions := make([]position, len(projects))
	for i, project := range projects {
		positions[i] = position{project.ID, project.Order}
	}
	return r.reorder(ctx, positions)
}

func (r *projectRepository) SetFeatured(ctx context.Context, id uuid.UUID, featured bool) (models.Project, error) {
	return r.one(ctx, `UPDATE projects SET is_featured = $3 WHERE id = $1 AND tenant_id = $2 RETURNING `+projectColumns, id, tenant.ID(ctx), featured)
}
