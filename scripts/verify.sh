#!/usr/bin/env bash
#
# Run the same quality gates as CI.
#
# Usage: scripts/verify.sh [docs|backend|frontend|e2e|lighthouse|all]   (default: all)
#        scripts/stack-test.sh checks the container images; it needs Docker.
#
#   POSTGRES_URL   Server for the database integration tests. Without it those
#                  tests are skipped, so set it before trusting a green run.
#   GOVULNDB_URL   Alternative vulnerability database for restricted networks.

set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
target="${1:-all}"

step() { printf '\n==> %s\n' "$*"; }

docs() {
  cd "$root"
  step "documentation links"
  python3 scripts/check-doc-links.py
  if command -v shellcheck >/dev/null; then
    step "shellcheck"
    shellcheck scripts/*.sh
  fi
}

backend() {
  cd "$root/backend"
  step "gofmt"
  unformatted="$(gofmt -l .)"
  if [[ -n "$unformatted" ]]; then
    printf 'needs gofmt:\n%s\n' "$unformatted" >&2
    return 1
  fi
  step "go vet"
  go vet ./...
  step "go test -race"
  profile="$(mktemp)"
  trap 'rm -f "$profile"' EXIT
  go test ./... -race -count=1 -coverpkg=./internal/... -coverprofile="$profile"
  step "coverage"
  if [[ -n "${POSTGRES_URL:-}" ]]; then
    python3 "$root/scripts/check-coverage.py" "$profile"
  else
    printf 'warning: POSTGRES_URL is not set; database tests and the coverage check were skipped\n' >&2
  fi
  step "go build"
  go build ./...
  step "govulncheck"
  go run golang.org/x/vuln/cmd/govulncheck@latest ${GOVULNDB_URL:+-db="$GOVULNDB_URL"} ./...
}

frontend() {
  cd "$root/frontend"
  step "npm ci"
  npm ci --no-fund
  step "lint";      npm run lint
  step "typecheck"; npm run typecheck
  step "unit tests"; npm run test:coverage
  step "build";     npm run build
  step "npm audit"; npm audit --omit=dev --audit-level=high
}

e2e() {
  cd "$root/frontend"
  step "e2e"
  npm run test:e2e -- --trace off
}

lighthouse() {
  cd "$root/frontend"
  step "lighthouse"
  npm run lighthouse
}

case "$target" in
  docs|backend|frontend|e2e|lighthouse) (set -e; "$target") ;;
  all) (docs); (backend); (frontend); (e2e); (lighthouse) ;;
  *) printf 'unknown target: %s\n' "$target" >&2; exit 2 ;;
esac
printf '\nAll %s gates passed.\n' "$target"
