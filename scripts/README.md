# Scripts

| Script | Purpose |
|---|---|
| `verify.sh` | Runs every CI gate; `make verify` calls it |
| `smoke-test.sh` | Checks a running installation from the outside |
| `stack-test.sh` | Starts `deploy/compose.yml` locally with TLS and runs all checks against it |
| `backup-db.sh` | Backs up the database, see below |
| `restore-db.sh`, `restore-drill.sh` | Restore a backup; prove that restoring works |
| `install-hooks.sh`, `pre-commit-checks.sh` | Git pre-commit hook |
| `load-test.js` | k6 load test, see [`docs/PERFORMANCE.md`](../docs/PERFORMANCE.md) |
| `check-coverage.py` | Fails when a Go package is not tested enough |
| `check-doc-links.py` | Finds broken links in the documentation |

# PostgreSQL database backups

`backup-db.sh` creates a timestamped PostgreSQL custom-format archive with
`pg_dump`. Custom-format archives are compressed by PostgreSQL and can be
restored with `pg_restore`. The script writes to a temporary file in the
destination directory and atomically renames it only after `pg_dump` succeeds.

The script requires `POSTGRES_URL` and never prints its value. When `pg_dump`
fails, its messages are shown with any credentials removed.

## Configuration

Copy [backup-db.env.example](backup-db.env.example) to a protected location
and set `POSTGRES_URL` out of band:

```sh
sudo install -d -m 0700 /etc/tany-ai
sudo install -o root -g backup -m 0640 scripts/backup-db.env.example /etc/tany-ai/backup-db.env
sudoedit /etc/tany-ai/backup-db.env
```

The supported variables are:

- `POSTGRES_URL` — required PostgreSQL connection URL.
- `BACKUP_DIR` — destination directory; defaults to `/var/backups/tany-ai`.
- `BACKUP_RETENTION_COUNT` — newest backups to keep; `0` disables this rule.
- `BACKUP_RETENTION_DAYS` — delete backups older than this many days; `0`
  disables this rule.
- `BACKUP_PREFIX` — safe filename prefix; defaults to `tany-ai-db`.

Both retention rules are applied when enabled, so the stricter rule wins.
Generated files are named `<prefix>-YYYYMMDDTHHMMSSZ.dump` and have mode
`0600`.

Validate configuration without connecting to PostgreSQL or creating a file:

```sh
set -a
. /etc/tany-ai/backup-db.env
set +a
scripts/backup-db.sh --dry-run
```

The host running the script needs `pg_dump` in the major version of the server
(18) or a newer one: `pg_dump` refuses to read a server that is newer than itself.
Many distributions ship an older version; the
[packages of PostgreSQL](https://www.postgresql.org/download/) have all of them.

## systemd timer

The included units assume the script is installed at
`/usr/local/libexec/tany-ai/backup-db.sh`, the environment file is at
`/etc/tany-ai/backup-db.env`, and a system user named `backup` owns the backup
directory. Set those up once (adapt account commands for the host):

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin backup
sudo install -d -o backup -g backup -m 0700 /var/backups/tany-ai
sudo install -d -m 0755 /usr/local/libexec/tany-ai
sudo install -m 0750 scripts/backup-db.sh /usr/local/libexec/tany-ai/backup-db.sh
sudo install -m 0644 scripts/backup-db.service /etc/systemd/system/backup-db.service
sudo install -m 0644 scripts/backup-db.timer /etc/systemd/system/backup-db.timer
sudo systemctl daemon-reload
sudo systemctl enable --now backup-db.timer
```

The timer runs daily around 02:30 in the host's local timezone, with up to a
15-minute delay. `Persistent=true` runs a missed backup after the host returns.
Run one immediately and inspect its generic status output with:

```sh
sudo systemctl start backup-db.service
sudo journalctl -u backup-db.service --since today
```

If `BACKUP_DIR` is changed, update `ReadWritePaths` in the service unit to the
same path before reloading systemd. The environment file must remain readable
by the `backup` service account and must not be committed.

## cron alternative

Install the script and configuration as above, then add this entry to the
`backup` user's crontab (`sudo crontab -u backup -e`):

```cron
30 2 * * * set -a; . /etc/tany-ai/backup-db.env; set +a; /usr/local/libexec/tany-ai/backup-db.sh
```

The script emits only the output-file path and non-sensitive status messages;
cron mail or the host's cron logging can be used for failure notification.
