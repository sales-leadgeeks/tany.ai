#!/usr/bin/env bash
#
# Restores a backup made by backup-db.sh into an empty database.
#
# Usage: scripts/restore-db.sh <file.dump>
#
#   RESTORE_POSTGRES_URL   The database to fill. It must exist and hold no tables,
#                          so a mistake cannot overwrite live data.
#
# Everything happens in one transaction: after an error the database is as empty
# as before. Afterwards, run the migrations and point POSTGRES_URL to it.

set -euo pipefail
set +x

die() {
  printf 'restore-db: error: %s\n' "$*" >&2
  exit 1
}

[[ $# -eq 1 && "$1" != -* ]] || { sed -n '3,12s/^# \{0,1\}//p' "$0" >&2; exit 2; }
file="$1"
target="${RESTORE_POSTGRES_URL:-}"
[[ -n "$target" ]] || die "RESTORE_POSTGRES_URL is required"
[[ -r "$file" ]] || die "cannot read $file"
for tool in pg_restore psql; do
  command -v "$tool" >/dev/null || die "$tool was not found in PATH"
done
pg_restore --list "$file" >/dev/null 2>&1 || die "$file is not a complete pg_dump archive"

tables="$(psql "$target" -XAtqc "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')" 2>/dev/null)" ||
  die "cannot connect to the database in RESTORE_POSTGRES_URL"
[[ "$tables" == 0 ]] || die "the target database already has $tables tables; restore into an empty one"

# Tools of PostgreSQL 17 and later begin with a setting that older servers refuse, and
# in a recovery nobody should have to look for another version of them first. The
# COMMIT is sent only when the archive was read to its end.
statements() {
  printf 'BEGIN;\n'
  pg_restore --file=- --no-owner --no-acl "$file" | sed '1,40{/^SET transaction_timeout = 0;$/d;}' &&
    printf 'COMMIT;\n'
}
# The messages name the object that failed, never the connection URL.
statements | psql "$target" -Xqv ON_ERROR_STOP=1 >/dev/null ||
  die "the restore failed; the target database is unchanged"
psql "$target" -Xqc 'ANALYZE' >/dev/null

printf 'restore-db: restored %s tables, schema version %s\n' \
  "$(psql "$target" -XAtqc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" \
  "$(psql "$target" -XAtqc 'SELECT version FROM schema_migrations' 2>/dev/null || printf 'unknown')"
