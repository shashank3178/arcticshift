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
export ARCTICSHIFT_MIGRATOR_IMAGE="${release}-migrator"
echo "Ensuring PostgreSQL is running..."
"${compose[@]}" up -d database
echo "Creating pre-deploy database backup..."
./scripts/backup-postgres.sh
echo "Pulling immutable release $release"
"${compose[@]}" pull app scheduler
"${compose[@]}" --profile release pull migrator
echo "Applying additive/forward database migrations..."
"${compose[@]}" --profile release run --rm migrator
echo "Starting release..."
"${compose[@]}" up -d --no-deps app scheduler proxy
healthy=false
for attempt in $(seq 1 30); do
  if "${compose[@]}" exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then healthy=true; break; fi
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
