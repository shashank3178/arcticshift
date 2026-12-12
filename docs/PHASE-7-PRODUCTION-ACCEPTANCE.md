# Phase 7 — Production acceptance for the public demonstration

## Goal and scope

This phase is an operational acceptance pass for an academic/open-source demonstration deployment. It is intentionally not a certification exercise and does not add enterprise-only infrastructure. The goal is to produce repeatable evidence that ArcticShift can orchestrate a real Airbyte sync, that data is independently visible at the destination, and that the basic recovery and operating paths work.

A green application health check or an Airbyte `SUCCEEDED` status is not sufficient proof that destination records exist. Destination verification is a separate check.

## What is included

- Extended the gated live Airbyte runner with deployment health and worker access-control checks.
- Added a destination verification hook that calls a read-only HTTPS endpoint which queries the actual destination and reports a row count.
- Supports comparison with an independently known expected destination row count.
- Retains a machine-readable `arcticshift-acceptance-report.json` in the GitHub Actions run as a 30-day artifact when the runner reaches its report-writing stage.
- Keeps real provider execution opt-in and requires the existing destructive-test guard and dedicated disposable Airbyte fixtures.
- Defines a practical manual recovery drill and a small operational readiness checklist.

## Destination verification contract

Configure these values in the GitHub Actions `airbyte-e2e` environment:

| Setting | Type | Purpose |
|---|---|---|
| `ARCTICSHIFT_DESTINATION_VERIFY_URL` | Secret | HTTPS URL for a read-only destination verifier |
| `ARCTICSHIFT_DESTINATION_VERIFY_TOKEN` | Secret, optional | Bearer token for the verifier |
| `ARCTICSHIFT_EXPECTED_DESTINATION_ROWS` | Variable, optional | Independently established exact destination row count |

The verifier must query the destination system directly (for example, execute a read-only `COUNT(*)` against the dedicated demonstration table or query the destination API) and return JSON in this shape:

```json
{
  "rowCount": 125,
  "checkedAt": "2026-12-12T12:00:00.000Z",
  "destination": "demo-warehouse",
  "object": "public.customer_events"
}
```

The runner accepts `rowCount`, `rows`, or `count` as the count field. It requires HTTP 200, HTTPS and a non-negative numeric count. If an exact expected count is configured, the returned value must match it. If no exact count is configured, a positive count is required. A verifier can intentionally report zero only when the expected count is explicitly set to `0`.

Keep the verifier read-only and scoped to a disposable demonstration table/schema. Do not expose database credentials in the verifier URL, response body, logs or repository. Prefer a small authenticated endpoint hosted inside the destination network rather than opening a database port to GitHub-hosted runners. The token is passed as a bearer header and is not printed by the runner.

If no verifier URL is configured, the destination check is marked **skipped**, not passed. The workflow can still exercise the other scenarios, but the run is not considered complete destination acceptance until independent destination evidence is attached.

## Run the acceptance workflow

The workflow is manually triggered from GitHub Actions → **Live Airbyte acceptance** and runs only in the `airbyte-e2e` environment. It starts real jobs, retries a failed job and cancels a long-running job. It must never target a production/customer workspace.

Required environment settings and fixture preparation are documented in [Phase 5 — Real Airbyte end-to-end validation](PHASE-5-E2E-VALIDATION.md). Keep the destructive guard set to `true` only after confirming the three fixture pipelines are disposable.

Before running:

1. Deploy the intended ArcticShift commit and confirm the public HTTPS URL is reachable.
2. Confirm the `/api/health` endpoint returns HTTP 200 and database status `ok`.
3. Confirm the one-minute worker scheduler is running and uses the same `CRON_SECRET` as the deployed application.
4. Configure three disposable pipelines: deterministic success, controlled failure, and long-running cancellation.
5. Configure the Airbyte connection webhook to the ArcticShift webhook endpoint.
6. Configure the destination verifier and, where possible, an independent expected row count.
7. Ensure the source fixture is deterministic and the destination object is empty/reset before the run if an exact count is expected.

The runner checks:
- Successful sync reaches `SUCCEEDED` and has a finish timestamp.
- Controlled failure reaches `FAILED` or `INCOMPLETE` and retains an error summary.
- Retry creates a new job and replaying the same idempotency key returns the same retry job.
- Cancellation is accepted and later reconciled to `CANCELLED`.
- Receiver authentication, event deduplication and worker processing using a uniquely identified test event.
- Persisted byte/row observations match the provider job-detail counters when those counters exist.
- Health endpoint reports application/database readiness; unauthenticated worker access returns 401.
- Authenticated worker invocation succeeds.
- Destination verifier confirms data independently, unless explicitly skipped.

### Important webhook distinction

The automated receiver test posts a controlled test event directly to ArcticShift. It proves receiver authentication, deduplication and processing; it does **not** prove that Airbyte itself delivered a webhook. For real webhook acceptance, inspect the Airbyte connection's webhook delivery history and confirm the provider's delivery received a successful response. Retain that evidence with the workflow report.

### Important metric distinction

Provider job counters and destination row counts measure different things. Deletes, deduplication, rejected records, normalization and connector semantics can make them differ. Record the verifier's destination/object and the query semantics used to establish the expected count. Missing provider counters remain unknown rather than being treated as zero.

## Recovery acceptance drill

The existing runner invokes the authenticated reconciliation worker and reports its event/submission/reconciliation summaries. That verifies the worker route is reachable and operational, but it does not simulate a process crash or prove an ambiguous submission was recovered. Perform this additional drill once in the deployed demonstration environment:

1. Use a disposable long-running pipeline and record its local job ID, submission ID and Airbyte job ID.
2. In a controlled staging/demo window, interrupt the application after the provider accepts a sync but before the local submission response is durably recorded. Prefer a temporary app-process interruption or a test-only network fault; do not delete or edit database rows manually.
3. Restore the app and provider connectivity. Invoke the worker using the authenticated scheduler or the documented internal worker request.
4. Confirm the original provider job is correlated to the original submission and that no second provider sync was created.
5. Confirm the reservation becomes `ACCEPTED` when the provider job is uniquely identified. If it cannot be uniquely identified, `UNKNOWN` is the safe expected result and must be resolved by an administrator after checking Airbyte.
6. For a missed-webhook check, suppress delivery for a disposable job, allow polling reconciliation to observe its terminal status, then restore delivery and confirm the late webhook does not regress that terminal status.
7. Save worker output, Airbyte job history and the resulting ArcticShift job/submission detail as evidence.

Do not run fault injection against a production/customer workload. Never clear an `UNKNOWN` reservation merely to make the test green; verify the provider console first. The application intentionally prefers a visible unresolved state over an accidental duplicate sync.

## Demonstration operational readiness

Use this short checklist before sharing the public demo URL:

- [ ] HTTPS works and the browser has no certificate warning.
- [ ] `/api/health` returns 200 and reports database `ok`.
- [ ] Auth0 login/logout and callback URLs match the deployed domain.
- [ ] A normal user can create a workspace, installation, source/destination integrations and a pipeline.
- [ ] Real Airbyte job history shows the same run ID/status as ArcticShift.
- [ ] Destination verifier confirms the expected demonstration records exist.
- [ ] Retry and cancellation scenarios behave as expected on disposable fixtures.
- [ ] Worker scheduler runs once per minute; unauthenticated worker requests are rejected.
- [ ] Webhook receiver is configured and real provider delivery history has been inspected.
- [ ] At least one database backup exists and the restore instructions are available.
- [ ] Secrets are not committed, exposed in client bundles or printed in logs.
- [ ] Demo source/destination data is synthetic or approved for public demonstration.

For a small academic deployment, a single VM, PostgreSQL, the existing worker scheduler, Docker health checks, a daily database dump and a basic external uptime check are a reasonable starting point. Full enterprise observability, multi-region failover, formal SLOs, on-call integrations and automated chaos testing are intentionally out of scope.

## Current execution status

The acceptance code and runbook are committed to the repository. The GitHub workflow has not been executed against the user's deployed Airbyte instance in this implementation session. No destination verifier URL/token, deployed application URL, Airbyte workspace credentials, destination query result or recovery fault-injection evidence was available. Therefore no actual destination write, live webhook delivery, or recovery drill is claimed as verified here.

A successful future run with a destination verifier configured, plus the operator evidence above, is the acceptance evidence for the demonstration release. A run with the destination verifier skipped is useful integration evidence but is not destination acceptance.
