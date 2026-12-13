#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ -f .env.production ]] || { echo "Missing .env.production" >&2; exit 2; }
set -a
source .env.production
set +a
mkdir -p backups
chmod 700 backups
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="backups/arcticshift-${timestamp}.dump"
compose=(docker compose --env-file .env.production -f docker-compose.production.yml)
trap 'rm -f "$target"' ERR
"${compose[@]}" exec -T database sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-acl' > "$target"
test -s "$target"
chmod 600 "$target"
"${compose[@]}" exec -T database pg_restore --list < "$target" >/dev/null
sha256sum "$target" > "${target}.sha256"
chmod 600 "${target}.sha256"
trap - ERR
if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  command -v rclone >/dev/null 2>&1 || { echo "BACKUP_REMOTE is set but rclone is not installed." >&2; exit 2; }
  rclone copyto "$target" "${BACKUP_REMOTE%/}/$(basename "$target")"
  rclone copyto "${target}.sha256" "${BACKUP_REMOTE%/}/$(basename "$target").sha256"
  echo "Encrypted/off-host backup copy uploaded to configured rclone remote."
fi
find backups -type f -name 'arcticshift-*.dump' -mtime +"${BACKUP_RETENTION_DAYS:-14}" -delete
find backups -type f -name 'arcticshift-*.dump.sha256' -mtime +"${BACKUP_RETENTION_DAYS:-14}" -delete
echo "Backup created: $target"
