# Phase 0–1 implementation audit

**Branch:** `feat/arcticshift-vortex-hero`  
**Scope:** Existing Airbyte data flow, metrics provenance, persistence, installation capability detection, and webhook ingestion.

## Existing application data flow (audited)

1. **Installation creation** — `src/app/(app)/connections/page.tsx` calls `POST /api/engine-installations`. The API normalizes Cloud/Core API base URLs, encrypts client credentials, and creates `EngineInstallation`.
2. **Authentication and provider requests** — `src/lib/data-service/client.ts` obtains an application access token, caches it per installation, retries once after a 401, and makes server-side API calls.
3. **Connectivity check** — `POST /api/engine-installations/[id]/test` reads the configured workspace and updates installation health timestamps.
4. **Connector creation** — `POST /api/integrations` creates source/destination resources through the provider API and stores their external IDs locally.
5. **Stream discovery** — `GET /api/integrations/streams` calls the stream-discovery endpoint; normal discovery may use provider cache, while explicit refresh bypasses it.
6. **Pipeline creation/update** — `POST/PATCH /api/pipelines` writes provider connection configuration and stores local pipeline metadata/configuration.
7. **Job start** — `POST /api/pipelines/[id]/run` posts a sync request and creates a local `JobRun` with PENDING status.
8. **Activity list** — `GET /api/jobs` reads persisted local job rows. The activity page also requests detail for active jobs.
9. **Job detail/metrics** — `GET /api/jobs/[id]` reads `jobs/{externalJobId}`, updates the local job row, and samples bytes/rows. The monitor derives throughput from adjacent samples.
10. **Dashboard** — `src/app/(app)/dashboard/page.tsx` uses database counts and persisted job/audit records. The headline counts are database-backed, not hard-coded demo metrics.

## Phase 0 findings

### Real data and current limitations

- The dashboard's project, integration, pipeline, active-job, success, and failure counts come from PostgreSQL.
- Job list values come from `JobRun`; no hard-coded sample job rows were found in the audited dashboard/activity flow.
- The monitor and pipeline-list fixed-width animated progress bars were synthetic. They did not represent measured percentages.
- Missing sample values were coerced to zero in the monitor's chart series and instantaneous throughput labels. This made unknown data appear as zero.
- The monitor, activity page, and pipeline list polled every second, causing repeated provider reads and database writes.
- The job detail handler assumed `GET jobs/{id}` was supported on every configured installation. It did not persist endpoint capability state.
- Job metric history was explicitly deleted after 24 hours by the job detail handler.
- The legacy `JobMetricSample` schema stored only bytes, rows, and sample time; it did not record units, source, quality, or provider observation time.
- Webhook/event ingestion was not present.
- The integration client is server-side and token caching is already implemented; keep provider credentials out of browser code.
- The current pipeline run endpoint uses a provider jobs POST operation. Its compatibility should be covered by a deployment-specific contract test; do not assume a matching GET operation exists simply because job creation succeeds.

### Metrics currently available in the UI

- Rows loaded: local `JobRun.rowsSynced`, populated from a job-detail response when that response contains `rowsSynced`.
- Bytes transferred: local `JobRun.bytesSynced`, populated from a job-detail response when that response contains `bytesSynced`.
- Duration: provider duration when parseable, otherwise a locally calculated elapsed duration for terminal jobs.
- Rows/sec and bytes/sec: derived from two samples; not provider-native instantaneous rates.
- Dashboard success/failure: counts of locally persisted `JobRun.status` values over all retained jobs, not a time-windowed success rate.
- Exact completion percentage: not available because a trustworthy expected total is not stored. The UI now explicitly withholds it.

## Phase 1 implementation

### Database

- Added `ProviderCapability`: per-installation capability status, check time, and structured evidence.
- Added `ProviderEvent`: durable webhook event inbox with event deduplication, provider IDs, occurrence/receipt timestamps, raw sanitized JSON, and processing state.
- Added `MetricObservation`: organization-scoped metric time series with decimal-safe values, units, native/derived source kind, quality, observation/ingestion times, calculation version, and dimensions.
- Added nullable encrypted webhook secret to `EngineInstallation`.
- Preserved `JobMetricSample` for backwards compatibility and historical data.
- Added migration `20261212120000_observability_foundation`; existing job samples are not deleted.

### Installation capability detection

- Installation creation provisions a random 256-bit webhook secret and stores it encrypted.
- The creation response returns a one-time webhook setup payload. The Connections page displays the URL and secret once with copy controls. Existing installations can use the Configure / rotate webhook action to provision a new secret and invalidate the old URL.
- Connectivity test verifies token-authenticated workspace read and persists authentication/workspace/webhook-ingestion capabilities.
- Job-detail, attempt, per-stream, and OpenTelemetry capabilities are not inferred from Cloud/Core deployment type. Job detail becomes AVAILABLE after a successful detail read; 405/501 marks it UNSUPPORTED. Attempt and stream capabilities are explicitly UNKNOWN until verified against a deployment response; OpenTelemetry remains unknown until separately configured/verified.
- The Connections page shows capability states returned by the installation API.

### Event ingestion

- Added `POST /api/webhooks/airbyte/[installationId]` and `POST /api/engine-installations/[id]/webhook/rotate`.
- Authenticates using the installation's encrypted random secret (URL token for webhook providers that only accept a URL; optional header for providers supporting custom headers).
- Limits request body size, validates JSON object payloads, redacts sensitive-key fields, and persists event payloads.
- Uses provider event ID where present, otherwise a deterministic SHA-256 payload key. Duplicate deliveries return accepted/duplicate without creating another event.
- A scheduled worker now normalizes documented success/failure notification envelopes. It prefers an explicit job ID; otherwise it correlates only when the Airbyte payload includes a connection ID and a matching active local job exists. Events without safe identifiers are recorded as ignored rather than guessed.
- Committed counters are persisted as destination-side rows/bytes. Emitted counters are retained in the sanitized event payload but are not mislabeled as committed destination metrics.
- The worker rejects stale notifications that predate a job or an already-persisted terminal state, and claims inbox events with a five-minute processing lease so concurrent invocations do not normally process the same event. Unmatched events remain retryable.

### Job metrics and operator behavior

- Successful job detail reads now create `MetricObservation` rows for reported bytes and rows, including units, source kind, quality, and observed timestamp. Counters are parsed as exact BigInt values; unsafe JavaScript numeric values are rejected rather than silently rounded. Added tenant-scoped `GET /api/jobs/[id]/metrics` with metric/time filters for reading persistent observations.
- Legacy job samples are no longer deleted by the interactive job-detail handler. The scheduled retention task now removes samples older than 30 days, metric observations older than 180 days, and processed provider events older than 30 days. Unprocessed events are never removed by this policy.
- Sampling interval increased to five seconds.
- 405/501 endpoint failures mark job-detail read as unsupported, and subsequent polls use the local persisted snapshot rather than repeatedly calling that endpoint.
- Activity, monitor, and pipeline-list polling reduced from one second to five seconds; list views cap refresh fan-out to the latest 10 active jobs.
- Removed synthetic progress bars from the monitor and pipeline list, and removed zero-filled missing metric points. Rates/charts now require two valid monotonic samples.

## Phase 1 completion status and boundaries

- **Webhook projection:** implemented for the documented Airbyte success/failure notification envelope. The webhook contract exposes connection identity, success/failure, committed/emitted counters, duration, and error text; it does not guarantee a job ID. The worker never guesses across unrelated pipelines.
- **Scheduled reconciliation:** implemented in `POST/GET /api/internal/observability/worker`. It polls active local jobs through the existing server-side API client, persists fresh counters/status, updates capability evidence, and continues to use local snapshots when the provider reports 405/501.
- **Per-stream and attempt data:** intentionally not fabricated. Airbyte's documented notification payload does not contain attempt arrays or stream-level counters. The existing generic job-detail response has not been verified against a live Cloud and Self-Managed deployment in this environment. These capabilities remain unknown until a real response contract is captured; add typed tables only after that verification rather than storing invented semantics.
- **Retention:** implemented as explicit bounded retention (180 days for metric observations, 30 days for legacy samples, 30 days for processed events). Unprocessed events are retained for retry. Raw events are already recursively redacted and size-limited at ingestion.
- **Tests:** added deterministic tests for documented webhook normalization, committed/emitted counters, unknown payload behavior, large integer precision, provider lifecycle states, timestamp parsing, constant-time secret comparison, deterministic event keys, recursive redaction, and the API client's 401 token-refresh/retry behavior. CI now runs on the feature branch as well as main/PRs.
- **Environment verification:** Prisma migration, typecheck, test suite, and build are configured in GitHub Actions. They still require the workflow to run successfully; this editing session cannot execute the project's database-backed application runtime or prove a live Airbyte instance's endpoint compatibility.

## Operational setup

- Apply migrations with `npm run db:deploy` (or `npx prisma migrate deploy`) and regenerate Prisma Client with `npm run db:generate`.
- Set `CRON_SECRET` in the deployment environment. The included `vercel.json` invokes the worker every minute; Vercel supplies the bearer token when this environment variable is configured. For other hosts, schedule an authenticated GET or POST to `/api/internal/observability/worker` every 1–5 minutes using `Authorization: Bearer $CRON_SECRET`.
- Regenerate Prisma Client via `npm run db:generate`.
- For newly created installations, copy the one-time webhook URL from Connections and configure it in Airbyte's webhook notification settings.
- Existing installations have no webhook secret until an operator uses Configure / rotate webhook in Connections. The newly generated URL and secret are shown once.
- Test connectivity again after migration to populate capability results.

## Explicit non-claims

- Webhook ingestion persists authenticated, deduplicated events; the scheduled worker normalizes documented success/failure notifications and reconciles active jobs. Live Airbyte delivery and provider-specific payload compatibility still require staging verification.
- A workspace read does not prove job-detail, per-stream statistics, or OpenTelemetry support.
- A provider API response sampled every five seconds is not necessarily changing every five seconds. UI freshness must use observation timestamps.
- No application build, Prisma migration, GitHub Actions run result, or live Airbyte integration test has been observed from this repository-edit session.


## Phase 2 — Migration observability dashboard

Implemented on `feat/arcticshift-vortex-hero`.

### Dashboard experience
- Replaced the organization-count landing dashboard with a migration observability workspace.
- Added persisted job-state KPIs: active migrations, completed success rate, recent record and byte totals.
- Added execution health distribution for succeeded, running/queued, failed and cancelled jobs.
- Added provider-observed row/byte history with 24-hour, 7-day and 30-day views.
- Added recent migration runs with links to the existing job monitor.
- Added connection observability for enabled installations, installations with a recorded successful check, available/unknown capabilities, and unprocessed webhook inbox events.
- Added recent workspace audit activity and links into pipelines, activity and connection management.
- Dashboard refreshes server data every 15 seconds and supports manual refresh.

### Data integrity rules
- All dashboard queries are organization-scoped.
- BigInt job counters are serialized as decimal strings and formatted without lossy integer conversion in KPI/table summaries.
- Trend charts use only `OBSERVED` metric observations and preserve per-job identity; for each job/metric/time bucket they retain the latest cumulative sample rather than summing repeated samples.
- Missing observations are rendered as an explicit empty state, not zero.
- The charts are labelled as cumulative observed data movement, not instantaneous throughput. A trustworthy throughput rate requires valid consecutive monotonic samples and is not inferred from isolated observations.
- Connection verification count means an installation has a recorded successful check; it is not a real-time provider availability guarantee.

### Files
- `src/app/(app)/dashboard/page.tsx`
- `src/components/dashboard-observability.tsx`

### Verification note
The implementation was committed through GitHub's repository API. A local dependency install, Prisma-backed typecheck, test run, browser session and live Airbyte exercise were not available in this editing session; do not treat the dashboard as runtime-verified until the project's CI/deployment environment completes those checks.


## Phase 3–7 — Execution lifecycle and production-readiness implementation

See [PRODUCTION-READINESS-IMPLEMENTATION.md](./PRODUCTION-READINESS-IMPLEMENTATION.md) for the current acceptance matrix and deployment hand-off.

- Added a linked retry-run API. A retry is a new sync job against the same connection; it is not represented as an in-place provider attempt restart.
- Added persisted provider attempt and stream metric records. They are created only from fields actually returned by a provider job-detail response; job totals are never copied onto streams.
- Extended the tenant-scoped job metrics endpoint and monitor UI to expose attempt and stream histories and to offer retry for failed/incomplete runs.
- Added per-installation capability promotion when attempt/stream records are observed.
- Added a schema migration to repair missing webhook processing lease columns on databases created from the original observability migration, plus retry lineage, request idempotency and attempt/stream tables.
- Added deterministic parser tests for provider attempt/stream payloads and for intentionally absent details.
- The existing CI run inspected during this pass failed TypeScript checking in the dashboard observation type and did not reach migration, tests or build. The missing jobId field was corrected afterward. A passing workflow for the latest commit has not yet been observed.
- Production deployment, live Airbyte Cloud/Self-Managed contract tests, browser E2E, multi-tenant database tests, backups/restore and monitoring configuration remain deployment acceptance tasks, not claimed as completed.
