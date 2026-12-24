package repos

import (
	"context"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// SkillRepository exposes persistence operations for skills.
type SkillRepository interface {
	List(ctx context.Context, params ListParams) ([]models.Skill, int64, error)
	Create(ctx context.Context, skill models.Skill) (models.Skill, error)
	Update(ctx context.Context, skill models.Skill) (models.Skill, error)
	Delete(ctx context.Context, id uuid.UUID) error
	Reorder(ctx context.Context, pairs []models.Skill) error
}

// SkillLookupRepository is implemented by repositories that can load an
// existing skill before applying an update.
type SkillLookupRepository interface {
	Get(ctx context.Context, id uuid.UUID) (models.Skill, error)
}

// SkillOrderRepository supplies the next order for a newly created skill.
type SkillOrderRepository interface {
	NextOrder(ctx context.Context) (int, error)
}

const skillColumns = `id, name, "order"`

// NewSkillRepository constructs SkillRepository backed by SQL.
func NewSkillRepository(db *sqlx.DB) SkillRepository {
	return &skillRepository{orderedTable[models.Skill]{db: db, name: "skills", columns: skillColumns, sortable: map[string]string{
		"order": `"order"`,
		"name":  "name",
	}}}
}

type skillRepository struct{ orderedTable[models.Skill] }

func (r *skillRepository) Create(ctx context.Context, s models.Skill) (models.Skill, error) {
	return r.one(ctx, `INSERT INTO skills (tenant_id, name, "order") VALUES ($1, $2, $3) RETURNING `+skillColumns, tenant.ID(ctx), s.Name, s.Order)
}

func (r *skillRepository) Update(ctx context.Context, s models.Skill) (models.Skill, error) {
	return r.one(ctx, `UPDATE skills SET name = $3, "order" = $4 WHERE id = $1 AND tenant_id = $2 RETURNING `+skillColumns, s.ID, tenant.ID(ctx), s.Name, s.Order)
}

func (r *skillRepository) Reorder(ctx context.Context, skills []models.Skill) error {
	positions := make([]position, len(skills))
	for i, skill := range skills {
		positions[i] = position{skill.ID, skill.Order}
	}
	return r.reorder(ctx, positions)
}
