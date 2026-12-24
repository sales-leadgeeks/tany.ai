package repos

import (
	"context"
	"regexp"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

func TestSkillRepositoryList(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewSkillRepository(sqlx.NewDb(db, "sqlmock"))

	params := ListParams{Limit: 10, Page: 1, SortField: "order", SortDir: "asc"}

	id1 := uuid.New()
	id2 := uuid.New()

	rows := sqlmock.NewRows([]string{"id", "name", "order"}).
		AddRow(id1, "Go", 1).
		AddRow(id2, "TS", 2)

	countRows := sqlmock.NewRows([]string{"count"}).AddRow(2)

	mock.ExpectQuery(regexp.QuoteMeta(`SELECT id, name, "order" FROM skills ORDER BY "order" ASC, id LIMIT $1 OFFSET $2`)).
		WithArgs(10, 0).
		WillReturnRows(rows)

	mock.ExpectQuery(regexp.QuoteMeta(`SELECT COUNT(*) FROM skills`)).
		WillReturnRows(countRows)

	skills, total, err := repo.List(context.Background(), params)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if total != 2 {
		t.Errorf("expected total 2, got %v", total)
	}
	if len(skills) != 2 {
		t.Errorf("expected 2 skills, got %v", len(skills))
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestSkillRepositoryCreate(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewSkillRepository(sqlx.NewDb(db, "sqlmock"))

	skill := models.Skill{
		Name:  "Go",
		Order: 1,
	}

	id := uuid.New()
	rows := sqlmock.NewRows([]string{"id", "name", "order"}).
		AddRow(id, skill.Name, skill.Order)

	mock.ExpectQuery(regexp.QuoteMeta(`INSERT INTO skills (name, "order") VALUES ($1, $2) RETURNING id, name, "order"`)).
		WithArgs(skill.Name, skill.Order).
		WillReturnRows(rows)

	res, err := repo.Create(context.Background(), skill)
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

func TestSkillRepositoryDelete(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewSkillRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	mock.ExpectExec(regexp.QuoteMeta(`DELETE FROM skills WHERE id = $1`)).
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

func TestSkillRepositoryDeleteNotFound(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewSkillRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	mock.ExpectExec(regexp.QuoteMeta(`DELETE FROM skills WHERE id = $1`)).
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
