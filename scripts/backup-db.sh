#!/usr/bin/env bash

set -euo pipefail
set +x

# Keep generated names deterministic so count-based retention can sort them.
export LC_ALL=C
umask 077

usage() {
  cat <<'USAGE'
Usage: backup-db.sh [--dry-run]

Create a timestamped, compressed PostgreSQL custom-format backup using
POSTGRES_URL. Configuration is read from exported environment variables:

  POSTGRES_URL              Required PostgreSQL connection URL.
  BACKUP_DIR                Destination directory (default: /var/backups/tany-ai).
  BACKUP_RETENTION_COUNT    Number of newest backups to keep; 0 disables this rule
                            (default: 7).
  BACKUP_RETENTION_DAYS     Delete backups older than this many days; 0 disables
                            this rule (default: 30).
  BACKUP_PREFIX             Filename prefix (default: tany-ai-db).

--dry-run validates configuration and pg_dump availability without connecting
to PostgreSQL or writing a file.
USAGE
}

die() {
  printf 'backup-db: error: %s\n' "$*" >&2
  exit 1
}

DRY_RUN=0
while (( $# > 0 )); do
  case "$1" in
    --dry-run|-n)
      DRY_RUN=1
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      die "unknown option"
      ;;
  esac
done

POSTGRES_DSN="${POSTGRES_URL:-}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/tany-ai}"
BACKUP_RETENTION_COUNT="${BACKUP_RETENTION_COUNT:-7}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
BACKUP_PREFIX="${BACKUP_PREFIX:-tany-ai-db}"

if [[ -z "$POSTGRES_DSN" ]]; then
  die "POSTGRES_URL is required"
fi

if [[ -z "$BACKUP_DIR" ]]; then
  die "BACKUP_DIR must not be empty"
fi

validate_nonnegative_integer() {
  local name="$1"
  local value="$2"

  if [[ ! "$value" =~ ^[0-9]+$ ]]; then
    die "$name must be a non-negative integer"
  fi
}

validate_nonnegative_integer BACKUP_RETENTION_COUNT "$BACKUP_RETENTION_COUNT"
validate_nonnegative_integer BACKUP_RETENTION_DAYS "$BACKUP_RETENTION_DAYS"

if [[ ! "$BACKUP_PREFIX" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
  die "BACKUP_PREFIX may contain only letters, numbers, dot, underscore, and hyphen"
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  die "pg_dump was not found in PATH"
fi

if [[ -e "$BACKUP_DIR" && ! -d "$BACKUP_DIR" ]]; then
  die "BACKUP_DIR is not a directory"
fi

RETENTION_COUNT=$((10#$BACKUP_RETENTION_COUNT))
RETENTION_DAYS=$((10#$BACKUP_RETENTION_DAYS))

if (( DRY_RUN == 1 )); then
  if [[ -d "$BACKUP_DIR" && ! -w "$BACKUP_DIR" ]]; then
    die "BACKUP_DIR is not writable"
  fi

  printf 'backup-db: dry-run validation passed; no database connection or file write was attempted\n'
  printf 'backup-db: compressed backups would be written to %s\n' "$BACKUP_DIR"
  exit 0
fi

if ! mkdir -p -- "$BACKUP_DIR"; then
  die "could not create BACKUP_DIR"
fi

if [[ ! -d "$BACKUP_DIR" || ! -w "$BACKUP_DIR" ]]; then
  die "BACKUP_DIR is not writable"
fi

tmp_file=""
cleanup() {
  if [[ -n "$tmp_file" && -e "$tmp_file" ]]; then
    rm -f -- "$tmp_file" || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
final_file="${BACKUP_DIR}/${BACKUP_PREFIX}-${timestamp}.dump"

if [[ -e "$final_file" ]]; then
  die "a backup already exists for the current timestamp"
fi

if ! tmp_file="$(mktemp "${BACKUP_DIR}/.${BACKUP_PREFIX}-${timestamp}.tmp.XXXXXX")"; then
  die "could not create a temporary backup file"
fi

# PostgreSQL's custom format is compressed by pg_dump and is suitable for
# pg_restore. Its messages name the host and the user but never the password; the
# filter is there in case that changes.
if ! diagnostics="$(pg_dump \
  --dbname="$POSTGRES_DSN" \
  --format=custom \
  --file="$tmp_file" 2>&1 >/dev/null)"; then
  sed -E 's#://[^@[:space:]]*@#://[credentials]@#g' <<<"$diagnostics" >&2
  die "pg_dump failed; the temporary backup was removed"
fi

if [[ ! -s "$tmp_file" ]]; then
  die "pg_dump produced an empty backup"
fi

if ! chmod 600 "$tmp_file"; then
  die "could not secure the temporary backup file"
fi

# The temporary file is in BACKUP_DIR, so this rename is atomic on the target
# filesystem and never exposes a partially written final backup.
if ! mv -- "$tmp_file" "$final_file"; then
  die "could not publish the backup file"
fi
tmp_file=""

printf 'backup-db: created %s\n' "$final_file"

if (( RETENTION_DAYS > 0 )); then
  if ! find "$BACKUP_DIR" \
    -maxdepth 1 \
    -type f \
    -name "${BACKUP_PREFIX}-*.dump" \
    -mtime "+$RETENTION_DAYS" \
    -delete; then
    die "could not apply age-based retention"
  fi
fi

if (( RETENTION_COUNT > 0 )); then
  # Generated filenames use a fixed UTC timestamp, so Bash's C-locale glob
  # order is newest-to-oldest when iterated from the end of the array.
  nullglob_was_set=0
  if shopt -q nullglob; then
    nullglob_was_set=1
  fi
  shopt -s nullglob
  candidates=( "$BACKUP_DIR/${BACKUP_PREFIX}-"*.dump )
  if (( nullglob_was_set == 0 )); then
    shopt -u nullglob
  fi

  backups=()
  for candidate in "${candidates[@]}"; do
    if [[ -f "$candidate" ]]; then
      backups+=("$candidate")
    fi
  done

  backup_total=${#backups[@]}
  if (( backup_total > RETENTION_COUNT )); then
    delete_until=$((backup_total - RETENTION_COUNT))
    for ((index = 0; index < delete_until; index++)); do
      if ! rm -f -- "${backups[index]}"; then
        die "could not apply count-based retention"
      fi
    done
  fi
fi
