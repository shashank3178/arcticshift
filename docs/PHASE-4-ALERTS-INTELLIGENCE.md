# Phase 4 — Alerts and migration intelligence

## Delivered

ArcticShift now includes configurable workspace alert rules, a deduplicated incident inbox, lifecycle controls, and scheduled evaluation by the authenticated observability worker.

### Detection rules

- **Repeated failures:** alert when failed/incomplete runs for a pipeline meet the configured count inside the time window.
- **No successful sync:** alert when a pipeline has job history but no successful run inside the configured window.
- **Long-running migration:** alert when an active job exceeds the configured age.
- **Stale telemetry:** alert when previously observed provider telemetry stops updating for an active job; providers that have never reported metrics do not trigger a stale-telemetry alert.
- **Throughput regression:** compare the latest observed bytes/second interval with the median of preceding valid intervals; alert when the drop meets the configured percentage. Requires at least four valid intervals and monotonic observations; missing/invalid samples do not trigger a false regression.

Rules can apply to one pipeline or all pipelines in the active workspace. Severity is INFO, WARNING or CRITICAL.

### Incident lifecycle and delivery

- Alert rules and incidents are persisted in PostgreSQL with organization-scoped foreign keys and unique dedupe keys.
- Repeated evaluations refresh an existing incident rather than creating a new incident every worker run.
- Incidents are reopened if a resolved condition recurs.
- Incidents can be acknowledged, resolved and reopened by workspace writers; each mutation is audited.
- New incidents create in-app Notification records for workspace members.
- Deleting a rule deletes its associated incident history by database cascade.
- The worker returns evaluated/opened/refreshed/resolved counts for operational monitoring.

### APIs

- `GET/POST /api/alerts/rules`
- `PATCH/DELETE /api/alerts/rules/{id}`
- `GET /api/alerts?status=OPEN|ACKNOWLEDGED|RESOLVED|ALL`
- `PATCH /api/alerts/{id}` with `{"status":"ACKNOWLEDGED"|"RESOLVED"|"OPEN"}`

All reads and writes are scoped to the active organization. Rule creation, edits, deletion and incident lifecycle changes require OWNER, ADMIN or DEVELOPER membership.

### UI

- Added an Alerts item to the workspace sidebar.
- Added `/alerts` with a rule builder, active alert summary, incident inbox, status filtering, acknowledge/resolve/reopen controls, and configured-rule management.
- Alert descriptions link back to the associated migration run when available.

## Operational boundaries

- Alert evaluation runs as part of the existing scheduled worker; the configured CRON schedule must be active.
- Throughput regression is based on persisted provider-reported cumulative byte counters and is intentionally suppressed until enough valid samples exist. It is not a provider-native instantaneous metric.
- No email, Slack, PagerDuty or webhook notification channel is configured in this phase. New incidents create in-app Notification records; external delivery channels require provider credentials and delivery retry policies.
- Rules are opt-in; no default rules are silently enabled.
- Worker cadence controls detection latency. It is not a hard real-time alerting guarantee.

## Verification

The migration, typecheck, tests, production build and Docker builds must pass in CI after this commit. A live alert acceptance test requires staging data that exercises each condition and confirms the scheduled worker and notification records. No production alerting or external notification delivery is claimed.
