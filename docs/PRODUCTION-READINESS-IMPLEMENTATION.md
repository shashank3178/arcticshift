# ArcticShift production-readiness implementation

**Branch:** `feat/arcticshift-vortex-hero`  
**Scope:** Execution lifecycle, metric ingestion, recovery, tenant boundaries, CI and production hand-off.

This document distinguishes committed application behavior from checks that require a configured PostgreSQL/Auth0/Airbyte environment. A green CI run is necessary but does not prove compatibility with a particular Airbyte Cloud or Self-Managed deployment.

## Implemented in this pass

### 1. Migration execution lifecycle

- Added a retry endpoint: `POST /api/jobs/:id/retry`.
- Retry is intentionally a **new Airbyte sync job on the same connection**, linked to the failed/incomplete prior local run. It is not represented as a restart of an internal Airbyte attempt.
- Only failed and incomplete runs are retryable. A retry is rejected while another run for the pipeline is active.
- Pipeline row locking serializes retry requests; request idempotency keys allow safe replay of a request whose response was lost.
- Retry submission creates a new local job record, increments the local retry lineage number, records the parent job ID, updates pipeline state and writes an audit event.
- A provider response without a usable job ID is treated as a failed submission; no synthetic provider job identifier is generated.
- Existing pipeline configuration validation and source/destination/project/installation consistency checks remain the gate before a pipeline can be saved and run.

### 2. Real-time, stream-level and attempt-level observability

- Added normalized `JobAttempt` and `StreamMetricObservation` persistence models and SQL migration.
- The job-detail poller and scheduled reconciliation worker now inspect provider-returned attempt arrays and nested stream statistics.
- The adapter recognizes common provider response variants for attempt IDs/numbers, status, start/finish timestamps, committed/emitted bytes and records, and stream name/namespace.
- Stream and attempt rows are written only when those fields are actually present in the provider response. Job-level totals are never copied onto individual streams.
- Provider capabilities `job_attempts` and `stream_metrics` become AVAILABLE only after actual corresponding records are observed. Missing data remains unknown, not zero and not unsupported.
- `GET /api/jobs/:id/metrics` now returns generic metric observations plus attempt and stream metric history, with tenant-scoped job lookup, time filtering and bounded result limits.
- The job monitor exposes attempt history and stream metric tables, and labels unavailable provider data as not reported.
- Retry runs are linked by `retryOfJobId`; their local lineage number is distinct from provider attempt numbers within a single job.

**Compatibility boundary:** Airbyte API response shapes vary by API generation and deployment. The adapter is deliberately tolerant of known field aliases, but live Cloud and Self-Managed contract fixtures are still required before declaring stream/attempt metrics supported for every deployment. The capability state is per installation.

### 3. Reliability, retries, recovery and error handling

- Provider job status and metrics continue to be reconciled by the authenticated scheduled worker, independently of an open browser tab.
- Webhook inbox processing remains idempotent, leased, bounded and retryable; events without safe identifiers are not correlated by guesswork.
- The retry API uses a request idempotency key and serializes operations for the same pipeline.
- Provider API errors remain server-side; retry failures return stable error codes and troubleshooting suggestions rather than raw provider payloads.
- Existing metric provenance, quality, exact counter parsing, missing-value behavior and retention policies remain in place.
- New SQL migration backfills the missing webhook processing lease/attempt columns for databases created from the original observability migration, and creates the attempt/stream tables and retry lineage fields.

### 4. Security and tenant isolation

- User-facing retry and metric endpoints first resolve the authenticated organization and scope job lookups to that organization.
- Retry permission is restricted to OWNER, ADMIN and DEVELOPER roles through the existing writer policy.
- Provider credentials remain encrypted at rest and are used only by the server-side API client.
- Webhook delivery remains authenticated by a per-installation secret and body-size limited; payloads are redacted before durable storage.
- Scheduled worker access remains protected by a constant-time comparison against `CRON_SECRET`; the route is not an interactive user endpoint.
- The retry audit record captures the parent run and retry lineage without recording provider credentials.

### 5. CI and deployment hand-off

The repository CI workflow runs Prisma client generation/typecheck, deploys migrations against a disposable PostgreSQL service, runs Vitest and builds Next.js. The new normalizer tests cover exact large counters, stream/attempt extraction and the absence of fabricated metrics.

## Deployment checklist

1. Configure production `DATABASE_URL`, Auth0 settings, `APP_BASE_URL`, `APP_ENCRYPTION_KEY` (32 random bytes encoded as 64 hex characters), and `CRON_SECRET` (high entropy).
2. Back up PostgreSQL, deploy the code, run `npm ci`, `npm run db:deploy`, then `npm run build`.
3. Confirm the deployment platform runs `/api/internal/observability/worker` every 1–5 minutes with `Authorization: Bearer $CRON_SECRET`. Vercel uses the checked-in one-minute cron schedule.
4. In Connections, test each installation and configure its one-time webhook URL in Airbyte. Rotate the webhook secret if the URL has been exposed.
5. Run a non-production migration using a disposable source/destination pair. Confirm connector tests, stream discovery, configuration save, sync submission, provider status reconciliation, webhook delivery, and persisted rows/bytes.
6. Inspect `GET /api/jobs/:id/metrics` and the monitor. Verify observed timestamps and source kinds. Verify attempts/streams only when the provider response contains them.
7. Force a controlled failure and verify failure status, error summary, audit event and retry lineage. Verify a repeated request with the same idempotency key returns the same local job.
8. Run tenant isolation checks with two organizations: cross-organization job IDs must return 404; viewers must be denied retry; webhook secrets must not be interchangeable between installations.
9. Verify retention on a staging database before enabling scheduled cleanup in production. Confirm unprocessed webhook events are retained.
10. Configure production alerting for worker failures, stale active jobs, webhook backlog, database saturation and provider API error rates. Set backups, restore tests, log retention and incident ownership.

## Acceptance test matrix

| Area | Required proof | Status in this code pass |
|---|---|---|
| Pipeline setup | Real source/destination connector creation, stream discovery and saved configuration | Existing flow retained; live provider run required |
| Job lifecycle | Submit, poll, terminal state and durable history | Existing flow plus retry lineage committed; live provider run required |
| Retry | Failed/incomplete only, no concurrent duplicate, idempotent replay | Endpoint and unit-level normalizer coverage committed; integration test required |
| Metrics | Exact rows/bytes with provenance and observation time | Existing persistence retained |
| Attempts | Provider attempt payload normalized and persisted | Implemented conditionally; provider contract test required |
| Streams | Per-stream counters persisted without job-total fabrication | Implemented conditionally; provider contract test required |
| Webhooks | Authentication, deduplication, redaction, lease/replay and reconciliation | Existing foundation retained; live delivery test required |
| Tenant isolation | Cross-tenant reads/mutations rejected | Route scoping present; automated multi-tenant integration test required |
| Recovery | Worker resumes after missed webhook/browser disconnect | Existing reconciliation worker retained; staging outage test required |
| Production deployment | Database migration, cron, secrets, live Airbyte and restore verification | Operator action required; not claimed complete |

## Explicit limitations / remaining external work

- No production database, Auth0 tenant, Airbyte credentials or deployment target are available to this repository editing session. No production deployment or live end-to-end migration is claimed.
- Stream and attempt metric extraction must be verified against actual Cloud and Self-Managed response fixtures. If a deployment returns a different envelope, add a captured, redacted fixture and a parser test before changing capability state.
- The current implementation does not provide a distributed queue, dead-letter UI, or operator replay UI. The database inbox and scheduled worker provide bounded recovery, not a full message-broker guarantee. Phase 4 adds in-app alerts; external email/chat/on-call delivery channels are not configured.
- A provider submission can be ambiguous if the HTTP request times out after Airbyte accepted it but before ArcticShift received the job ID. Inspect provider recent jobs before manually retrying such a case.
- Automated browser E2E and multi-tenant database integration tests still need to be run in an environment with the required secrets and services. CI's unit/typecheck/build/migration workflow is not a substitute for those tests.
- Production hardening still requires deployment-specific network egress policy for Self-Managed endpoints, secret rotation procedures, monitoring/alerting, backups and restore drills.


## Phase 5 — Live acceptance harness

The manually triggered `Live Airbyte acceptance` workflow and its disposable-environment requirements are documented in [Phase 5 — Real Airbyte end-to-end validation](PHASE-5-E2E-VALIDATION.md). It is intentionally separate from pull-request CI because it creates, retries and cancels real provider jobs. A successful ordinary CI run does not substitute for the live acceptance workflow or the operator-assisted recovery fault-injection drill.
