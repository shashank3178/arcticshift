#!/usr/bin/env bash
set -Eeuo pipefail
if [[ $# -ne 1 ]]; then echo "Usage: $0 backups/arcticshift-YYYYMMDDTHHMMSSZ.dump" >&2; exit 2; fi
backup="$1"
[[ -f "$backup" && -s "$backup" ]] || { echo "Backup file not found or empty." >&2; exit 2; }
if [[ ! -f "${backup}.sha256" ]]; then echo "Expected checksum file ${backup}.sha256" >&2; exit 2; fi
(cd "$(dirname "$backup")" && sha256sum -c "$(basename "$backup").sha256")
echo "WARNING: this replaces the current ArcticShift application database."
read -r -p "Type RESTORE to continue: " confirmation
[[ "$confirmation" == "RESTORE" ]] || { echo "Restore cancelled."; exit 1; }
cd "$(dirname "$0")/.."
compose=(docker compose --env-file .env.production -f docker-compose.production.yml)
"${compose[@]}" stop app scheduler
"${compose[@]}" exec -T database pg_restore -U "${POSTGRES_USER:-arcticshift}" -d "${POSTGRES_DB:-arcticshift}" --clean --if-exists --no-owner --no-acl < "$backup"
"${compose[@]}" up -d app scheduler
echo "Restore finished. Verify /api/health, sign-in, workspace access and migration history before reopening traffic."
