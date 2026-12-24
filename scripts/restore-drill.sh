#!/usr/bin/env bash
#
# Proves that backups can be restored: makes one, restores it into a temporary
# database on the same server, compares every table, and removes everything again.
#
# Usage: scripts/restore-drill.sh
#
#   POSTGRES_URL   The database to back up. It is only read. The role must be
#                  allowed to create databases.

set -euo pipefail
set +x

die() {
  printf 'restore-drill: error: %s\n' "$*" >&2
  exit 1
}

source_url="${POSTGRES_URL:-}"
[[ -n "$source_url" ]] || die "POSTGRES_URL is required"
[[ "$source_url" =~ ^(postgres(ql)?://[^/]+/)[^?]+(\?.*)?$ ]] || die "POSTGRES_URL must look like postgres://user:password@host/database"
name="tanyai_drill_$(date -u +%Y%m%d%H%M%S)_$$"
target_url="${BASH_REMATCH[1]}${name}${BASH_REMATCH[3]:-}"

here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
work="$(mktemp -d)"
created=0
cleanup() {
  ((created == 0)) || psql "$source_url" -Xqc "DROP DATABASE IF EXISTS $name WITH (FORCE)" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

# One line per table: its name, its number of rows and a checksum of their content.
fingerprint() {
  psql "$1" -XAtq <<'SQL'
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(md5(t::text), %L ORDER BY md5(t::text))), %L) FROM %I.%I t',
              schemaname || '.' || tablename, '', '-', schemaname, tablename)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1
\gexec
SQL
}

seconds() { printf '%s' "$SECONDS"; }

# Compared before and after, because a live database changes during the drill.
fingerprint "$source_url" >"$work/before"
[[ -s "$work/before" ]] || die "the database has no tables"

POSTGRES_URL="$source_url" BACKUP_DIR="$work/backups" "$here/backup-db.sh"
backup="$(find "$work/backups" -name '*.dump')"
fingerprint "$source_url" >"$work/after"

psql "$source_url" -Xqc "CREATE DATABASE $name" >/dev/null || die "cannot create a temporary database"
created=1
started="$(seconds)"
RESTORE_POSTGRES_URL="$target_url" "$here/restore-db.sh" "$backup"
took=$(($(seconds) - started))
fingerprint "$target_url" >"$work/restored"

problems=0
while IFS='|' read -r table rows sum; do
  if grep -qxF "$table|$rows|$sum" "$work/restored"; then
    continue
  elif grep -qxF "$table|$rows|$sum" "$work/after"; then
    printf 'DIFFERENT  %s\n' "$table"
    problems=$((problems + 1))
  else
    printf 'skipped    %s changed during the drill\n' "$table"
  fi
done <"$work/before"

((problems == 0)) || die "$problems table(s) differ from the original"
printf 'restore-drill: %s tables are identical; %s bytes restored in %s s\n' \
  "$(wc -l <"$work/restored" | tr -d ' ')" "$(wc -c <"$backup" | tr -d ' ')" "$took"
