package dto

import (
	"database/sql"

	"github.com/google/uuid"
	"github.com/lib/pq"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

// ProjectRequest captures payload for creating or updating a project entry.
type ProjectRequest struct {
	Title         string   `json:"title" binding:"required,min=2,max=160"`
	Description   string   `json:"description" binding:"omitempty,max=4000"`
	TechStack     []string `json:"tech_stack" binding:"omitempty,max=40,dive,min=1,max=32"`
	ImageURL      string   `json:"image_url" binding:"omitempty,http_url,max=2048"`
	ProjectURL    string   `json:"project_url" binding:"omitempty,http_url,max=2048"`
	Category      string   `json:"category" binding:"omitempty,max=80"`
	DurationLabel string   `json:"duration_label" binding:"omitempty,max=80"`
	PriceLabel    string   `json:"price_label" binding:"omitempty,max=120"`
	BudgetLabel   string   `json:"budget_label" binding:"omitempty,max=120"`
	Order         *int     `json:"order" binding:"omitempty,min=0,max=100000"`
	IsFeatured    *bool    `json:"is_featured"`
}

// Normalize implements httpapi.Normalizer.
func (r *ProjectRequest) Normalize() {
	trim(&r.Title, &r.Description, &r.ImageURL, &r.ProjectURL, &r.Category, &r.DurationLabel, &r.PriceLabel, &r.BudgetLabel)
	for i := range r.TechStack {
		trim(&r.TechStack[i])
	}
}

// ProjectResponse is returned by project endpoints.
type ProjectResponse struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Description   string   `json:"description"`
	TechStack     []string `json:"tech_stack"`
	ImageURL      string   `json:"image_url"`
	ProjectURL    string   `json:"project_url"`
	Category      string   `json:"category"`
	DurationLabel string   `json:"duration_label"`
	PriceLabel    string   `json:"price_label"`
	BudgetLabel   string   `json:"budget_label"`
	Order         int      `json:"order"`
	IsFeatured    bool     `json:"is_featured"`
}

// ProjectFeatureRequest toggles featured flag.
type ProjectFeatureRequest struct {
	IsFeatured *bool `json:"is_featured" binding:"required"`
}

// ToModel converts request to models.Project.
func (r ProjectRequest) ToModel(id uuid.UUID, existing models.Project) models.Project {
	result := existing
	result.ID = id
	result.Title = r.Title
	result.Description = sql.NullString{String: r.Description, Valid: r.Description != ""}
	// Without the field the list stays as it is; an empty list clears it.
	if r.TechStack != nil {
		result.TechStack = pq.StringArray(r.TechStack)
	}
	result.ImageURL = sql.NullString{String: r.ImageURL, Valid: r.ImageURL != ""}
	result.ProjectURL = sql.NullString{String: r.ProjectURL, Valid: r.ProjectURL != ""}
	result.Category = sql.NullString{String: r.Category, Valid: r.Category != ""}
	result.DurationLabel = sql.NullString{String: r.DurationLabel, Valid: r.DurationLabel != ""}
	result.PriceLabel = sql.NullString{String: r.PriceLabel, Valid: r.PriceLabel != ""}
	result.BudgetLabel = sql.NullString{String: r.BudgetLabel, Valid: r.BudgetLabel != ""}
	if r.Order != nil {
		result.Order = *r.Order
	}
	if r.IsFeatured != nil {
		result.IsFeatured = *r.IsFeatured
	}
	return result
}

// NewProjectResponse converts model to response struct.
func NewProjectResponse(project models.Project) ProjectResponse {
	return ProjectResponse{
		ID:            project.ID.String(),
		Title:         project.Title,
		Description:   project.Description.String,
		TechStack:     []string(project.TechStack),
		ImageURL:      project.ImageURL.String,
		ProjectURL:    project.ProjectURL.String,
		Category:      project.Category.String,
		DurationLabel: project.DurationLabel.String,
		PriceLabel:    project.PriceLabel.String,
		BudgetLabel:   project.BudgetLabel.String,
		Order:         project.Order,
		IsFeatured:    project.IsFeatured,
	}
}
