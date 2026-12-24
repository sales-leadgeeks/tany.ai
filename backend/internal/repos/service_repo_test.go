package repos

import (
	"context"
	"database/sql"
	"regexp"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/tanydotai/tanyai/backend/internal/models"
)

func TestServiceRepositoryCreate(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewServiceRepository(sqlx.NewDb(db, "sqlmock"))

	service := models.Service{
		Name:          "Web Dev",
		Description:   sql.NullString{String: "desc", Valid: true},
		PriceMin:      sql.NullFloat64{Float64: 10, Valid: true},
		PriceMax:      sql.NullFloat64{Float64: 100, Valid: true},
		Currency:      sql.NullString{String: "USD", Valid: true},
		DurationLabel: sql.NullString{String: "1wk", Valid: true},
		IsActive:      true,
		Order:         1,
	}

	id := uuid.New()
	rows := sqlmock.NewRows([]string{"id", "name", "description", "price_min", "price_max", "currency", "duration_label", "is_active", "order"}).
		AddRow(id, service.Name, service.Description.String, service.PriceMin.Float64, service.PriceMax.Float64, service.Currency.String, service.DurationLabel.String, service.IsActive, service.Order)

	mock.ExpectQuery(regexp.QuoteMeta(`INSERT INTO services (name, description, price_min, price_max, currency, duration_label, is_active, "order")
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id, name, description, price_min, price_max, currency, duration_label, is_active, "order"`)).
		WithArgs(service.Name, service.Description, service.PriceMin, service.PriceMax, service.Currency, service.DurationLabel, service.IsActive, service.Order).
		WillReturnRows(rows)

	res, err := repo.Create(context.Background(), service)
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

func TestServiceRepositoryDelete(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewServiceRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	mock.ExpectExec(regexp.QuoteMeta(`DELETE FROM services WHERE id = $1`)).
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

func TestServiceRepositoryDeleteNotFound(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewServiceRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	mock.ExpectExec(regexp.QuoteMeta(`DELETE FROM services WHERE id = $1`)).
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

func TestServiceRepositoryToggle(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	defer db.Close()

	repo := NewServiceRepository(sqlx.NewDb(db, "sqlmock"))

	id := uuid.New()

	rows := sqlmock.NewRows([]string{"id", "name", "description", "price_min", "price_max", "currency", "duration_label", "is_active", "order"}).
		AddRow(id, "Web Dev", "desc", 10, 100, "USD", "1wk", false, 1)

	mock.ExpectQuery(regexp.QuoteMeta(`UPDATE services SET is_active = NOT is_active WHERE id = $1 RETURNING id, name, description, price_min, price_max, currency, duration_label, is_active, "order"`)).
		WithArgs(id).
		WillReturnRows(rows)

	res, err := repo.Toggle(context.Background(), id, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if res.IsActive != false {
		t.Errorf("expected IsActive false, got %v", res.IsActive)
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
