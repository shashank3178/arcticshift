#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ -f .env.production ]] || { echo "Missing .env.production. See docs/PHASE-6-PRODUCTION-DEPLOYMENT.md" >&2; exit 2; }
release="${1:-}"
[[ "$release" =~ ^ghcr\.io/[a-z0-9._/-]+:[a-f0-9]{7,40}$ ]] || { echo "Usage: $0 ghcr.io/owner/arcticshift:<immutable-commit-sha>" >&2; exit 2; }
chmod 600 .env.production
mkdir -p .deployment
compose=(docker compose --env-file .env.production -f docker-compose.production.yml)
previous="$(cat .deployment/last-image 2>/dev/null || true)"
export ARCTICSHIFT_IMAGE="$release"
echo "Creating pre-deploy database backup..."
./scripts/backup-postgres.sh
echo "Pulling immutable release $release"
"${compose[@]}" pull app scheduler
echo "Applying additive/forward database migrations..."
"${compose[@]}" --profile release run --rm migrator
echo "Starting release..."
"${compose[@]}" up -d --no-deps app scheduler
healthy=false
for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error http://127.0.0.1:"${APP_PORT:-3000}"/api/health >/dev/null; then healthy=true; break; fi
  sleep 5
done
if [[ "$healthy" != true ]]; then
  echo "Health check failed for $release." >&2
  if [[ -n "$previous" ]]; then
    echo "Rolling application image back to $previous (database schema is NOT automatically rolled back)." >&2
    export ARCTICSHIFT_IMAGE="$previous"
    "${compose[@]}" pull app scheduler
    "${compose[@]}" up -d --no-deps app scheduler
  else
    echo "No previous release is recorded. Keep traffic disabled and restore only after assessing the pre-deploy backup." >&2
  fi
  exit 1
fi
printf '%s\n' "$release" > .deployment/last-image
chmod 600 .deployment/last-image
echo "Deployment healthy: $release"
