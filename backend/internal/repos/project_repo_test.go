package repos

import (
	"context"
	"database/sql"
	"regexp"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

func TestProjectRepositoryCreate(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewProjectRepository(sqlx.NewDb(db, "sqlmock"))

	project := models.Project{
		Title:         "Tany.ai",
		Description:   sql.NullString{String: "desc", Valid: true},
		TechStack:     pq.StringArray{"Go", "React"},
		ImageURL:      sql.NullString{String: "img", Valid: true},
		ProjectURL:    sql.NullString{String: "url", Valid: true},
		Category:      sql.NullString{String: "cat", Valid: true},
		DurationLabel: sql.NullString{String: "1mo", Valid: true},
		PriceLabel:    sql.NullString{String: "1k", Valid: true},
		BudgetLabel:   sql.NullString{String: "2k", Valid: true},
		Order:         1,
		IsFeatured:    true,
	}

	id := uuid.New()
	rows := sqlmock.NewRows([]string{"id", "title", "description", "tech_stack", "image_url", "project_url", "category", "duration_label", "price_label", "budget_label", "order", "is_featured"}).
		AddRow(id, project.Title, project.Description.String, project.TechStack, project.ImageURL.String, project.ProjectURL.String, project.Category.String, project.DurationLabel.String, project.PriceLabel.String, project.BudgetLabel.String, project.Order, project.IsFeatured)

	mock.ExpectQuery(regexp.QuoteMeta(`INSERT INTO projects (title, description, tech_stack, image_url, project_url, category, duration_label, price_label, budget_label, "order", is_featured)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
RETURNING id, title, description, tech_stack, image_url, project_url, category, duration_label, price_label, budget_label, "order", is_featured`)).
		WithArgs(project.Title, project.Description, project.TechStack, project.ImageURL, project.ProjectURL, project.Category, project.DurationLabel, project.PriceLabel, project.BudgetLabel, project.Order, project.IsFeatured).
		WillReturnRows(rows)

	res, err := repo.Create(context.Background(), project)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if res.ID != id {
		t.Errorf("expected ID %v, got %v", id, res.ID)
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestProjectRepositoryDelete(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewProjectRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	mock.ExpectExec(regexp.QuoteMeta(`DELETE FROM projects WHERE id = $1`)).
		WithArgs(id).
		WillReturnResult(sqlmock.NewResult(1, 1))

	err = repo.Delete(context.Background(), id)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestProjectRepositoryDeleteNotFound(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewProjectRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	mock.ExpectExec(regexp.QuoteMeta(`DELETE FROM projects WHERE id = $1`)).
		WithArgs(id).
		WillReturnResult(sqlmock.NewResult(1, 0))

	err = repo.Delete(context.Background(), id)
	if err != ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestProjectRepositorySetFeatured(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewProjectRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	rows := sqlmock.NewRows([]string{"id", "title", "description", "tech_stack", "image_url", "project_url", "category", "duration_label", "price_label", "budget_label", "order", "is_featured"}).
		AddRow(id, "Tany.ai", "desc", pq.StringArray{"Go"}, "img", "url", "cat", "1mo", "1k", "2k", 1, true)

	mock.ExpectQuery(regexp.QuoteMeta(`UPDATE projects SET is_featured = $2 WHERE id = $1 RETURNING id, title, description, tech_stack, image_url, project_url, category, duration_label, price_label, budget_label, "order", is_featured`)).
		WithArgs(id, true).
		WillReturnRows(rows)

	res, err := repo.SetFeatured(context.Background(), id, true)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if res.IsFeatured != true {
		t.Errorf("expected IsFeatured true, got %v", res.IsFeatured)
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
