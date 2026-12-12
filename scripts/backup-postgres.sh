#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
chmod 700 backups
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="backups/arcticshift-${timestamp}.dump"
compose=(docker compose --env-file .env.production -f docker-compose.production.yml)
trap 'rm -f "$target"' ERR
"${compose[@]}" exec -T database pg_dump -U "${POSTGRES_USER:-arcticshift}" -d "${POSTGRES_DB:-arcticshift}" -Fc --no-owner --no-acl > "$target"
test -s "$target"
chmod 600 "$target"
"${compose[@]}" exec -T database pg_restore --list < "$target" >/dev/null
sha256sum "$target" > "${target}.sha256"
chmod 600 "${target}.sha256"
find backups -type f -name 'arcticshift-*.dump' -mtime +"${BACKUP_RETENTION_DAYS:-14}" -delete
find backups -type f -name 'arcticshift-*.dump.sha256' -mtime +"${BACKUP_RETENTION_DAYS:-14}" -delete
echo "Backup created: $target"
