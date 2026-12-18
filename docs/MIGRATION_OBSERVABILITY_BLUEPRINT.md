# ArcticShift Migration Observability Blueprint

**Status:** Research-backed implementation plan  
**Branch:** `feat/arcticshift-vortex-hero`  
**Scope:** Airbyte Cloud and Airbyte Core integrations, live migration monitoring, durable metrics, operator experience.

## Executive direction

ArcticShift should be an observability, orchestration, and operational-intelligence control plane over Airbyte—not a second connector runtime. Airbyte remains responsible for connector execution and authoritative job outcomes. ArcticShift adds a better operational experience: normalized metrics, persistent history, freshness/SLO monitoring, actionable failure diagnosis, cross-pipeline analytics, and safe orchestration.

The product must never fabricate progress. Every metric needs provenance, an observation timestamp, a definition, and a freshness state. Native Airbyte values and ArcticShift-derived values must be distinguishable.

## Research findings

### Airbyte deployment and API

- Airbyte Core is free to self-host; the operator owns compute, upgrades, and maintenance.
- Airbyte Cloud is managed and usage-priced. The current public pricing page advertises a 14-day trial (400 credits, approximately 100 GB) without a credit card. Pricing/entitlements are subject to change; do not hard-code plan assumptions.
- Documented API bases:
  - Cloud: `https://api.airbyte.com/v1/`
  - Self-managed: `https://<AIRBYTE_HOST>/api/public/v1/`
  - Local: `http://localhost:8000/api/public/v1/`
- Use the documented public API and short-lived access-token lifecycle. Cache tokens until expiry; on a 401 refresh once, then stop retrying and surface an auth error.
- The current published Airbyte API reference index documents applications, sources, destinations, connections, streams, workspaces, permissions, health, and connector definitions. It does not list a general-purpose job-history/attempt endpoint. Airbyte's docs explicitly deprecate the old Configuration API and warn it may change without notice. Do not make internal Configuration API calls a product dependency.
- Airbyte documents webhook notifications for successful syncs, failed syncs, and connection updates in both Cloud and self-managed deployments. Cloud can also send email; self-managed notifications are webhook-based. Completion notifications include useful sync stats, but they are not a high-frequency live-progress stream.
- Airbyte's connection timeline documents status, amount of data moved, extracted records, loaded/committed records, total duration, retries, and timeline events such as syncs, refreshes, clears, settings changes, and schema changes.
- Airbyte explains that extracted counts can exceed loaded counts when retries occur. Loaded/committed counts are the better delivery measure.
- Airbyte's volume metric measures data observed by Airbyte in its serialized protocol, not necessarily physical destination storage size.
- Airbyte Self-Managed Enterprise OpenTelemetry metrics are published every minute and include sync count/status, moved GB, sync duration, and API request telemetry. This is Enterprise-only in the cited documentation; do not assume it exists for Core or Cloud plans.
- Airbyte's current workload architecture supports queued/running lifecycle states in capacity-enforced Cloud Pro/Enterprise Flex deployments. Queued is not a universal state across all plans.

### Competitive product patterns worth adopting

**Fivetran**
- Connection overview with sync frequency, 14-day average duration, last successful sync, schema changes in the last 30 days, warnings/errors.
- Sync-history chart with time-range filters and per-sync Extract / Process / Load stage breakdown.
- Usage and insights, schema-change history, alerts, audit trail, and connection-level operational controls.
- Platform connector and data models demonstrate the value of retaining event logs separately from continuously refreshed metadata snapshots.

**Estuary**
- OpenMetrics API exposes pipeline-level counters and gauges in a Prometheus-compatible format.
- Examples include captured documents, derived documents, materialized documents, logged errors, and latest-published timestamps.
- Useful product lesson: expose both cumulative counters and current-state/freshness gauges, with labels at task/collection level.

**Meltano / Singer**
- Useful baseline operational dimensions include record counts, HTTP request duration, sync duration, and batch processing time.
- This reinforces separating connector/API latency from end-to-end job duration.

## Metric catalogue

Persist native metrics whenever available. Derive only where the input data supports the calculation. Do not present estimates as native Airbyte readings.

| Metric | Definition | Preferred source | Notes |
|---|---|---|---|
| Job status | Provider job lifecycle state | Airbyte job/event interface | Preserve raw provider status and normalized status |
| Records extracted | Source records read | Airbyte job summary / attempt stats | Can exceed committed due to retries |
| Records committed | Records destination confirmed | Airbyte job summary / attempt stats | Primary delivery metric |
| Bytes emitted | Source-side bytes | Attempt/stream stats when available | Preserve provider semantics |
| Bytes committed | Destination-side bytes | Attempt/stream stats when available | Airbyte protocol volume, not destination disk size |
| Records/bytes filtered | Deliberately excluded data | Detailed stats when exposed | Null when unavailable; never assume zero |
| Duration | Actual job elapsed time | Provider start/end timestamps | Separate queue/wait time if available |
| Extraction rate | Extracted records / extraction seconds | Stage timings or timed samples | Derived, label calculation |
| Load rate | Committed records / load seconds | Stage timings or timed samples | Derived, label calculation |
| Throughput | Deferred; not exposed as a product metric until the provider supplies sufficiently fresh time-series samples | None in the current product | Do not present a derived rate as a live provider metric |
| Retry count | Attempts after first attempt | Attempt history | Preserve attempt-level outcomes |
| Stream health | Successful/failed streams | Per-stream stats | Null when provider doesn't expose it |
| Last successful sync | Completion timestamp | Job history/event | Core dashboard KPI |
| Data freshness | Now - latest destination/source data timestamp | Destination audit metadata or source cursor | Distinguish record freshness from sync completion freshness |
| Sync lag | Actual start - scheduled due time | Schedule + actual start | Only when schedule time is known |
| Failure rate | Failed/incomplete completed jobs / all completed jobs | Persisted job history | Define time window |
| Schema changes | Added/removed/changed streams or fields | Connection update events + schema snapshots | Keep event history |
| API latency | Provider API request duration | ArcticShift HTTP instrumentation | This measures ArcticShift-to-provider API, not connector runtime |
| Metric freshness | Now - last observed sample | ArcticShift ingestion | Always visible |

### Metric provenance contract

Each metric observation should carry:
- `provider` (e.g. `airbyte_cloud`, `airbyte_core`, `airbyte_otel`, `arcticshift_derived`)
- `metricKey`, numeric/string value, unit
- `observedAt` (provider event/sample time where available)
- `ingestedAt` (ArcticShift receive time)
- `sourceKind` (`native`, `derived`, `estimated`)
- `calculationVersion` for derived metrics
- `quality` (`fresh`, `stale`, `missing`, `partial`, `estimated`)
- provider job/attempt/stream identifiers and raw payload reference

Never convert missing values to zero. A missing stream statistic is not proof that zero records were processed.

## Integration strategy by deployment capability

### Tier 1 — documented public API (Cloud and Core)

Use the public API for workspace, source, destination, connection, connector definitions, stream properties, health, and configuration. Build an installation capability probe that records which operations are supported by the provider/version.

### Tier 2 — webhook event ingestion (Cloud and Core)

Provide a secure webhook endpoint per installation/workspace. Ingest success, failure, and connection-update events. Verify authenticity where Airbyte provides a verification mechanism; otherwise use unguessable endpoint secrets, allow-listed configuration where practical, strict payload validation, rate limiting, and replay protection. Store raw events before processing. Make handlers idempotent.

Webhooks provide low-latency completion/failure and schema-change signals, not continuous in-flight byte/record samples.

### Tier 3 — job/attempt detail adapter

At installation setup, detect whether the deployment exposes a supported job/attempt interface for that exact Airbyte version and deployment type. Prefer documented, stable endpoints. If no supported interface is available, do not silently call deprecated Configuration API endpoints. Mark live job detail capability as limited and use webhook completion events plus supported connection metadata.

For Cloud, do not assume an endpoint merely because a community SDK or third-party integration uses it. Verify endpoint availability and entitlement against the current official API contract before enabling it.

### Tier 4 — optional self-managed telemetry

For eligible Self-Managed Enterprise installations, allow customers to configure an OpenTelemetry collector/export path. Document the one-minute metric cadence and supported edition requirement. For Core, only offer metadata database ingestion as an explicitly experimental/version-pinned adapter if the customer knowingly enables it; Airbyte's internal database schema has no general stability guarantee. Never require database access for the default product.

## Persistence and data model evolution

The current Prisma schema already has `EngineInstallation`, `Integration`, `Pipeline`, `JobRun`, and `JobMetricSample`. Preserve these entities and evolve them incrementally.

Recommended additions:

1. **ProviderCapability** — installation, capability key, availability, detected version/edition, checkedAt, evidence/source.
2. **ProviderEvent** — installation, provider event ID/dedupe key, event type, external connection/job IDs, occurredAt, receivedAt, payload JSON, processing status.
3. **JobAttempt** — job, provider attempt ID/number, status, startedAt, endedAt, failure category/message, raw stats JSON.
4. **StreamRunMetric** — job/attempt, stream name/namespace, extracted/committed records and bytes, filtered counts, stream status, timestamps, raw stats.
5. **MetricSample** — general typed metric series with metric key, numeric value, unit, observedAt, ingestedAt, sourceKind, quality, dimensions JSON, calculationVersion.
6. **ConnectionSnapshot** — periodic normalized connection state, schedule, sync mode, selected streams, source/destination references, last successful sync, capturedAt.
7. **SchemaChangeEvent** — connection, stream/field change, change type, before/after schema fingerprints, occurredAt, actor if available.
8. **Alert / AlertDelivery** — rule, severity, state transitions, dedupe key, notification attempts and delivery results.

Keep `JobMetricSample` compatible during migration or replace it with a migration that copies its existing values. Store large counts and byte values as BigInt/decimal-safe values. Avoid floating-point storage for exact byte/record counters. Index by organization, pipeline/connection, job, stream, metric key, and observedAt. Partition high-volume samples/events by time once volume warrants it. Apply organization-scoped authorization to every read/write.

Store raw provider payloads only when needed for replay/debugging, encrypt sensitive payloads at rest, redact credentials and record content, and set a retention policy.

## Ingestion and live-update architecture

1. **Webhook first:** receive event, authenticate/validate, persist raw event, acknowledge quickly, enqueue processing.
2. **Reconciliation worker:** periodic polling of supported public resources and any verified job interface; reconcile missed/duplicate/out-of-order events.
3. **Capability-aware polling:** use adaptive intervals. Example targets: active supported job status every 2–5 seconds; metrics every 5–10 seconds only if provider data changes at that cadence; connection snapshots every 30–60 seconds; freshness checks every 1–5 minutes. These are ArcticShift targets, not Airbyte guarantees. Respect provider limits and observed update cadence.
4. **Event ordering:** deduplicate by provider event ID or stable hash; order by provider occurredAt; tolerate delayed delivery; never overwrite a newer state with an older event.
5. **Persistence:** append observations; do not overwrite history. Store current aggregate separately or compute it from the latest observation.
6. **Push to UI:** publish changes via Server-Sent Events or WebSockets from ArcticShift to the browser. Browser clients must not poll Airbyte directly or hold Airbyte credentials.
7. **Backfill:** on first connection, import available historical jobs/events; record the earliest available history boundary and never imply complete history if Airbyte doesn't provide it.

A polling interval is not the same as metric freshness. The UI must show when the underlying provider last changed/observed a value.

## Dashboard product blueprint

### Organization overview
- Active, queued (only if supported), failed, and successful pipelines.
- Records and bytes committed over selected periods.
- Success rate and median/p95 sync duration.
- Stale connections and time since last successful sync.
- Recent failures and schema changes.
- Top pipelines by volume, failures, and duration.

### Pipeline detail
- Source → destination identity, connector versions, sync mode, schedule, selected streams.
- Current state with explicit state age and last provider observation.
- Extracted vs committed records and bytes.
- Per-stream table with status, counts, bytes, duration, last activity, and error.
- Historical sync timeline with filters and attempt breakdown.
- Stage durations when actually available; otherwise don't fabricate Extract/Process/Load segments.
- Row/byte history only when provider observations exist. Show an indeterminate running state when no trustworthy completion denominator is available.
- Logs and failure explanation with links back to Airbyte's job/connection when available.

### Operations
- Searchable job history across connections.
- Failure inbox grouped by root-cause category and connector.
- Alerts for repeated failures, no successful sync within SLA, freshness breach, unusually long duration, schema drift, and stale telemetry.
- Audit log for user actions.
- Safe retry, pause/resume, manual sync, and configuration actions only where the provider capability and user permission are confirmed.

### UX differentiators
- One unified cross-workspace view.
- Per-stream diagnostics, not just connection-level status.
- Freshness and data-delivery SLOs.
- Historical baselines and anomaly detection.
- Explain why a metric is unavailable or stale.
- Actionable error grouping with retry/credential/schema/rate-limit/destination categories.
- Clear separation of provider-native vs ArcticShift-derived metrics.
- Accessible charts, time-range comparisons, export, saved views, and alert routing.

## Calculations and reliability rules

- Delivery ratio = committed / extracted only when extracted > 0 and both counters refer to compatible aggregation windows. It is a diagnostic ratio, not a universal progress percentage.
- Job completion percentage must only be displayed if the provider exposes a trustworthy denominator (e.g. known expected records/streams) or the job itself exposes progress. Otherwise show “records committed so far” and current status.
- Do not display a throughput rate or ETA in the current product. Revisit only if the provider exposes sufficiently frequent, timestamped counter samples.
- ETA requires a stable denominator and a robust recent throughput window. Label it “estimated,” show the window, and suppress it when throughput is zero/unstable or the denominator is unknown.
- Do not sum cumulative counters across repeated snapshots. Use latest value per counter, or deltas between samples.
- Keep attempts separate from jobs. Job-level totals can aggregate retries; attempt-level metrics explain why extracted and committed counts differ.
- Distinguish zero from unknown, not-yet-reported, unsupported, and stale.
- Use UTC timestamps in storage and localize only in presentation.

## Phased execution plan

### Phase 0 — capability and contract audit
- Inventory existing Airbyte client/server routes, sync actions, background jobs, and dashboard pages in the repository.
- Map each current UI metric to its source and identify mock/static values.
- Verify current Airbyte API operations against the official reference for Cloud and Core.
- Implement installation capability probing and provider adapter interfaces.
- Deliverable: capability matrix and integration contract tests.

### Phase 1 — durable event and metrics foundation
- Add Prisma migrations for provider capabilities, events, attempts, stream metrics, generic samples, snapshots, and schema changes.
- Add idempotent webhook ingestion and event processing.
- Add a reconciliation worker with adaptive backoff and stale-state detection.
- Implement metric provenance and quality/freshness states.
- Deliverable: persistent, auditable, replayable metrics pipeline.

### Phase 2 — authoritative job observability
- Implement provider-specific job adapters only for verified supported interfaces.
- Ingest completion/failure webhook payloads.
- Persist job and attempt summaries, stream metrics, and logs/links where available.
- Add historical backfill with explicit coverage boundaries.
- Deliverable: job history and detailed migration metrics without fabricated data.

### Phase 3 — dashboard rebuild
- Build organization overview, pipeline detail, job explorer, stream table, timeline, and log/error views.
- Replace mock metrics with database-backed queries.
- Add live server push and stale-data indicators.
- Deliverable: comparable-to-better core monitoring experience.

### Phase 4 — alerts and intelligence
- Add configurable SLOs, alert deduplication, notification channels, anomaly baselines, and failure classification.
- Compare current sync duration/volume against each pipeline's historical baseline.
- Deliverable: proactive operations rather than passive charts.

### Phase 5 — migration quality and governance
- Add schema drift/change history, freshness checks, stream coverage, data-delivery reconciliation, and audit trails.
- Add exportable reports and retention controls.
- Deliverable: enterprise-grade trust, compliance, and data quality visibility.

### Phase 6 — performance and scale
- Load-test event ingestion, worker concurrency, query patterns, and SSE/WebSocket fan-out.
- Add retention/rollups, time partitioning, caching, and organization isolation tests.
- Validate multi-installation, multi-workspace, and provider-version compatibility.
- Deliverable: production-ready multi-tenant operations.

## Acceptance criteria

- No dashboard metric is backed by placeholder/static demo data in production.
- Every displayed metric has provider/source, unit, observedAt, and freshness/quality.
- Missing metrics render as unavailable, never as zero.
- Duplicate/replayed webhook events do not double-count.
- Late events cannot roll state backwards.
- Historical job/stream samples survive page reloads and deployments.
- Cloud/Core differences are visible as capabilities, not hidden runtime failures.
- No undocumented Airbyte internal endpoint is required for the default integration.
- All Airbyte credentials remain server-side and encrypted; browser clients never receive access tokens.
- Organization isolation is tested for all observability queries.
- Tests cover retries, partial syncs, stale telemetry, missing stats, zero records, and out-of-order events.

## Key risks and decisions

1. **Cloud live progress gap:** the current published public API index does not expose a general-purpose job-history/attempt endpoint. Webhooks are completion/event notifications, not continuous progress. Do not promise real-time record counters for a Cloud tier until a supported interface is verified.
2. **Core metadata DB:** querying internal metadata DB can expose rich history but schema stability is not guaranteed. Keep it optional and version-pinned, not the baseline.
3. **Telemetry edition gating:** documented OpenTelemetry metrics are Self-Managed Enterprise-specific and one-minute cadence.
4. **Metric semantics:** extracted, emitted, committed, filtered, and destination physical storage bytes are different quantities. Preserve definitions.
5. **Connector heterogeneity:** stream-level stats, source timestamps, and incremental cursors vary. Use explicit unavailable states and connector-aware freshness definitions.
6. **Security:** webhook payloads and failure logs may contain sensitive details. Redact, encrypt, scope, and retain minimally.

## Research references

- Airbyte API docs: https://docs.airbyte.com/developers/api-documentation
- Airbyte API reference index: https://reference.airbyte.com/llms.txt
- Airbyte pricing: https://airbyte.com/pricing
- Airbyte connection timeline and metric semantics: https://docs.airbyte.com/platform/cloud/managing-airbyte-cloud/review-connection-timeline
- Airbyte notifications/webhooks: https://docs.airbyte.com/platform/cloud/managing-airbyte-cloud/manage-airbyte-cloud-notifications
- Airbyte workloads/jobs and retries: https://docs.airbyte.com/platform/understanding-airbyte/jobs
- Airbyte platform architecture: https://docs.airbyte.com/platform/understanding-airbyte/high-level-view
- Airbyte OpenTelemetry (Self-Managed Enterprise): https://github.com/airbytehq/airbyte/blob/master/docusaurus/platform_versioned_docs/version-2.0/operator-guides/open-telemetry.md
- Fivetran dashboard: https://fivetran.com/docs/getting-started/fivetran-dashboard
- Fivetran connection status and sync history: https://fivetran.com/docs/getting-started/fivetran-dashboard/connectors/status
- Fivetran platform connector: https://fivetran.com/docs/logs/fivetran-platform
- Estuary OpenMetrics API: https://docs.estuary.dev/reference/openmetrics-api/
- Meltano Singer metrics: https://sdk.meltano.com/en/latest/implementation/metrics.html
