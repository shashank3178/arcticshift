# ArcticShift REST API

All routes are same-origin. User-facing routes require an Auth0 session and resolve the active organization server-side. The internal observability worker and Airbyte webhook are separately authenticated machine endpoints.

Validation errors return 400, unauthenticated requests 401, permission failures 403, missing workspace-scoped resources 404, conflicts 409, and upstream failures use stable API error codes.

## Workspace and configuration

- GET, POST /api/organizations — list or create organizations
- GET, POST /api/projects — list or create projects
- GET, PATCH, DELETE /api/projects/:id — project detail and management
- GET, POST /api/engine-installations — list or configure installations
- POST /api/engine-installations/:id/test — live connectivity check
- GET /api/integrations — configured resources
- GET /api/integrations/catalog?installationId=&workspaceId= — live connector definitions
- POST /api/integrations — create a source or destination
- GET, POST /api/pipelines — list or create pipelines
- POST /api/pipelines/:id/run — reserve and submit a sync with an idempotency key

## Migration jobs and observability

- GET /api/jobs — workspace-scoped local job snapshots
- GET /api/jobs/:id — job detail and provider refresh where supported
- POST /api/jobs/:id/retry — submit a linked retry for an eligible failed/incomplete run
- POST /api/jobs/:id/cancel — request provider cancellation for a pending/running job; terminal status is confirmed asynchronously
- GET /api/jobs/:id/metrics — persistent job, attempt and stream metric history
- GET /api/webhooks/airbyte/:installationId — not supported; webhook receiver is POST-only
- POST /api/webhooks/airbyte/:installationId — authenticated, deduplicated Airbyte event ingestion
- GET, POST /api/internal/observability/worker — CRON_SECRET-protected reconciliation, submission recovery, alert evaluation and retention
- GET /api/sync-submissions/:id — workspace-scoped durable submission status
- POST /api/sync-submissions/:id/resolve — OWNER/ADMIN operator resolution of an UNKNOWN submission

## Alerts and migration intelligence

- GET, POST /api/alerts/rules — list or create workspace alert rules
- PATCH, DELETE /api/alerts/rules/:id — update or delete a workspace alert rule
- GET /api/alerts?status=OPEN|ACKNOWLEDGED|RESOLVED|ALL — incident inbox and counts
- PATCH /api/alerts/:id — acknowledge, resolve or reopen an incident

Writes to pipeline/job and alert-rule resources require OWNER, ADMIN or DEVELOPER membership. Submission manual resolution requires OWNER or ADMIN. Alert reads are available to all workspace members. Every resource lookup is scoped to the active organization; the worker is a privileged internal machine endpoint.
