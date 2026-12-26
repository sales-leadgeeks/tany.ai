#!/usr/bin/env bash
#
# Starts deploy/compose.yml on this machine as in production, with TLS and
# throwaway secrets, and checks it: the smoke test, signing in, two API instances,
# an update without downtime, and the restore drill. Everything is removed again.
#
# Usage: scripts/stack-test.sh
#
#   API_IMAGE, WEB_IMAGE   Images to test. Built from this checkout when not set;
#                          the web image has to be built for https://api.localhost.
#   POSTGRES_PORT          A free port for the database (default 5432).
#
# Needs Docker and curl, and the ports 80 and 443.

set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
site=https://localhost api=https://api.localhost
work="$(mktemp -d)"
export COMPOSE_PROJECT_NAME="tanyai-test-$$"

if [[ -z "${API_IMAGE:-}" ]]; then
  API_IMAGE=tanyai-api:test
  docker build --tag "$API_IMAGE" "$root/backend"
fi
if [[ -z "${WEB_IMAGE:-}" ]]; then
  WEB_IMAGE=tanyai-web:test
  docker build --tag "$WEB_IMAGE" --build-arg "NEXT_PUBLIC_API_URL=$api" --build-arg "NEXT_PUBLIC_SITE_URL=$site" "$root"
fi

compose() { docker compose --project-directory "$work" --file "$work/compose.yml" --file "$work/local.yml" "$@"; }
secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }

cleanup() {
  local status=$?
  ((status == 0)) || compose logs --tail 20 2>&1 | cut -c1-400 || true
  compose down --volumes --timeout 5 >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT

cp -R "$root/deploy/compose.yml" "$root/deploy/caddy" "$work/"
# Only on 127.0.0.1. On the machines of GitHub another program listens on 127.0.0.2:443 at
# times, and then nobody else can have the port on all addresses.
cat >"$work/local.yml" <<'YML'
services:
  caddy:
    ports: !override ["127.0.0.1:80:80", "127.0.0.1:443:443", "127.0.0.1:443:443/udp"]
YML
password="$(secret)"
cat >"$work/.env" <<ENV
COMPOSE_PROFILES=web
SITE_DOMAIN=localhost
API_DOMAIN=api.localhost
API_IMAGE=$API_IMAGE
WEB_IMAGE=$WEB_IMAGE
JWT_SECRET=$(secret)
POSTGRES_PASSWORD=$password
POSTGRES_PORT=${POSTGRES_PORT:-5432}
ENV
cat >"$work/api.env" <<'ENV'
AI_PROVIDER=mock
STORAGE_DRIVER=supabase
SUPABASE_URL=http://127.0.0.1:1
SUPABASE_BUCKET=none
SUPABASE_SERVICE_ROLE=none
ENV

# Everything on the ports 80 and 443, whatever its state.
port_users() {
  { sudo -n ss -Htuanp 2>/dev/null || ss -Htuanp 2>/dev/null; } | awk '$5 ~ /:(80|443)$/' || true
}

# Another program can hold a port for a moment, which says nothing about the stack.
start() {
  local attempt
  for attempt in 1 2 3 4 5; do
    if compose up --detach --wait --wait-timeout 180 2>&1 | tee "$work/start"; then
      return 0
    fi
    grep -q 'address already in use' "$work/start" || return 1
    printf 'attempt %s: a port is in use by\n%s\n' "$attempt" "$(port_users)"
    # Started again, the same container says that it has its ports, but nothing answers there.
    compose rm --stop --force caddy
    sleep 5
  done
  return 1
}

printf '\n==> start\n'
start
ADMIN_PASSWORD="$(secret)"
export ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD
compose run --rm --no-deps -e ADMIN_BOOTSTRAP_PASSWORD="$ADMIN_PASSWORD" --entrypoint /app/seed api

# Caddy signs certificates for localhost itself.
compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$work/ca.crt"
export CURL_CA_BUNDLE="$work/ca.crt"
export NO_PROXY=localhost,.localhost,127.0.0.1 no_proxy=localhost,.localhost,127.0.0.1

printf '\n==> smoke test\n'
"$root/scripts/smoke-test.sh" "$site" "$api"

printf '\n==> two instances and an update without downtime\n'
compose up --detach --wait --scale api=2 api
touch "$work/updating"
# A new request every tenth of a second, whether the earlier ones have an answer or not:
# one that has to wait for an instance must not keep the others from being sent.
(
  while [[ -e "$work/updating" ]]; do
    curl -sS --max-time 20 -o /dev/null -w '%{http_code} %{time_total}\n' "$api/readyz" >>"$work/answers" 2>>"$work/errors" &
    sleep 0.1
  done
  wait
) &
poll=$!
compose up --detach --wait --scale api=2 --force-recreate --no-deps api
sleep 3 # Caddy remembers the addresses of the old instances for a second.
rm "$work/updating"
wait "$poll"
total="$(wc -l <"$work/answers")" good="$(grep -c '^200 ' "$work/answers" || true)"
printf '%s of %s requests succeeded during the update; the longest took %s s\n' \
  "$good" "$total" "$(cut -d' ' -f2 "$work/answers" | sort -n | tail -1)"
[[ "$good" == "$total" && "$total" -gt 20 ]] || { cut -d' ' -f1 "$work/answers" | sort | uniq -c; sort "$work/errors" | uniq -c; exit 1; }

printf '\n==> restore drill\n'
# With the tools of the database's own version: pg_dump refuses a server that is newer than itself.
compose cp "$root/scripts" postgres:/tmp/scripts
compose exec -T --user postgres --env "POSTGRES_URL=postgres://tanyai:$password@127.0.0.1:5432/tanyai" postgres /tmp/scripts/restore-drill.sh

printf '\nThe production stack works.\n'
