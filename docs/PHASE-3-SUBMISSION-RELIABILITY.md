# Phase 3 — Durable sync submission reliability

## Objective

Prevent duplicate provider migrations when requests race, time out, lose their response, or fail while persisting the provider's accepted job locally.

## Design delivered

### Reservation before network I/O

- `SyncSubmission` persists organization, pipeline, idempotency key, run/retry kind, retry lineage, provider job ID, state and reconciliation timestamps.
- A PostgreSQL transaction locks the pipeline row, checks active jobs and unresolved reservations, and commits a new `SUBMITTING` reservation.
- The external provider POST happens after the transaction commits. No database transaction is held open during provider network I/O.
- A partial unique index permits at most one `SUBMITTING` or `UNKNOWN` reservation per pipeline.
- Request keys are unique within an organization for both reservations and JobRun rows.

### Outcome handling

| Outcome | Persisted state | Behavior |
|---|---|---|
| Provider returns job ID and local transaction succeeds | ACCEPTED | JobRun and reservation are committed together |
| Definite provider 4xx rejection (except request timeout 408) | REJECTED | Error recorded; same key cannot resubmit |
| Network error, abort, timeout, 408, 5xx, malformed success response | UNKNOWN | Duplicate starts blocked |
| Provider accepted but local persistence fails | UNKNOWN with external job ID | Worker fetches exact provider job and repairs local state |
| Process stops after reservation but before recording provider response | SUBMITTING, then UNKNOWN | Worker searches provider jobs; never automatically resubmits |

### Recovery

The scheduled observability worker checks stale reservations:

1. If an external job ID is known, fetch that exact provider job.
2. Otherwise query jobs for the reservation's connection and sync type.
3. Recover automatically only when exactly one candidate has a compatible creation time and an explicit matching connection ID.
4. Create the missing JobRun and mark the reservation ACCEPTED in one database transaction.
5. If no candidate, multiple candidates, provider lookup failure or insufficient correlation data exists, preserve UNKNOWN and block another start.

### Operator controls

- `GET /api/sync-submissions/{id}`: tenant-scoped status and linked job.
- `POST /api/sync-submissions/{id}/resolve`: OWNER/ADMIN-only, audited resolution.
- An administrator may provide a provider job ID for worker verification, or attest that no provider job exists after checking the provider console. The latter releases the reservation and requires a new idempotency key for a deliberate new run.
- Every manual resolution is audited.

## Operational requirements

- Apply the Prisma migration before deploying application code.
- Configure the scheduled worker and `CRON_SECRET`; automated recovery depends on it.
- Alert on old SUBMITTING/UNKNOWN reservations and monitor the worker's `submissions` result counts.
- Do not clear an UNKNOWN reservation until the provider console has been checked. An HTTP timeout is not proof that the provider rejected a job.
- Provider job-list response fields can differ by deployment/version. Automatic recovery intentionally fails closed when it cannot verify the connection ID.

## Verification

CI covers TypeScript, Prisma migrations, unit tests and the production/Docker build. A real provider timeout, provider job-list recovery, and administrator resolution still require staging credentials and a live Airbyte Cloud or Self-Managed installation. The code does not claim exactly-once execution from a provider that does not expose an idempotency key; instead it provides durable at-most-one unresolved local submission and fail-closed recovery.
