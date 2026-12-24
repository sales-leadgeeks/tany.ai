ifneq (,$(wildcard .env))
include .env
export $(shell sed -n 's/^\([^#=]*\)=.*/\1/p' .env)
endif

.PHONY: migrate migrate-down seed test build dev external-sync

migrate:
	@go run ./cmd/migrate up

migrate-down:
	@go run ./cmd/migrate down $(or $(STEPS),1)

seed:
	@go run ./cmd/seed

test:
	@go test ./...

build:
	@mkdir -p tmp
	@go build -o tmp/main ./cmd/api

dev:
	@./dev.sh

external-sync:
	@go run ./cmd/external-sync
