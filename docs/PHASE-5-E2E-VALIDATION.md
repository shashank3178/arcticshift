# Phase 5 — Real Airbyte end-to-end validation

## Delivered

- An opt-in live acceptance runner at `scripts/airbyte-e2e.mjs`, runnable with `npm run test:airbyte:e2e`.
- A manually triggered GitHub Actions workflow at `.github/workflows/airbyte-e2e.yml`. It runs only against the dedicated `airbyte-e2e` GitHub environment; it is not part of pull-request or normal CI.
- A tenant-scoped cancellation API at `POST /api/jobs/:id/cancel`. It only accepts active jobs, requests provider cancellation, records an audit event, and leaves terminal-state confirmation to reconciliation. A provider acceptance is not treated as proof that the job is already cancelled.
- The live runner checks successful completion, a deliberately failing fixture connection, retry lineage and idempotent replay, cancellation, webhook receiver authentication/deduplication/worker processing, persisted metric equality and source provenance, and worker execution.

## Provision a disposable Airbyte test environment

Do not point this suite at production. It creates real jobs, retries one job, and cancels another. Use a dedicated ArcticShift workspace and disposable source/destination connections on either Airbyte Cloud or Self-Managed.

Create three saved ArcticShift pipelines on the same enabled Airbyte installation:

1. **Success pipeline** — a deterministic small source to a disposable destination; it must complete successfully.
2. **Failure pipeline** — a controlled fixture expected to fail deterministically (for example, an intentionally invalid destination credential). Keep the pipeline itself saved and addressable; the run must be accepted by Airbyte and fail during execution so the retry API can be exercised.
3. **Cancellation pipeline** — a sufficiently long-running disposable sync so the cancellation request can be sent before it completes.

Configure the Airbyte connection webhook to point at the ArcticShift webhook URL for the same installation. Keep the webhook secret private. For the actual delivery check, inspect the Airbyte webhook delivery history and ArcticShift's persisted event/worker result after each real sync; the runner also sends a uniquely identified receiver test event to verify authentication and duplicate handling.

## GitHub environment configuration

Create the GitHub Actions environment named `airbyte-e2e`. Add these **environment secrets**:

| Secret | Meaning |
|---|---|
| `ARCTICSHIFT_BASE_URL` | Deployed ArcticShift origin, e.g. `https://app.example.com` |
| `ARCTICSHIFT_SESSION_COOKIE` | Authenticated browser session cookie string for a workspace OWNER/ADMIN/DEVELOPER |
| `ARCTICSHIFT_SUCCESS_PIPELINE_ID` | Saved success pipeline ID |
| `ARCTICSHIFT_FAILURE_PIPELINE_ID` | Saved controlled-failure pipeline ID |
| `ARCTICSHIFT_CANCEL_PIPELINE_ID` | Saved long-running cancellation pipeline ID |
| `ARCTICSHIFT_INSTALLATION_ID` | Airbyte installation ID used by all three pipelines |
| `ARCTICSHIFT_WEBHOOK_SECRET` | Plaintext webhook secret configured for that installation |
| `ARCTICSHIFT_CRON_SECRET` | Same secret used by the scheduled reconciliation worker |

Optional environment secrets/variables:

- Secret `ARCTICSHIFT_SUCCESS_CONNECTION_ID`: provider connection ID for the success pipeline, included in the receiver fixture event when set.
- Variable `ARCTICSHIFT_EXPECTED_BYTES`: exact expected committed bytes from an independent source-of-truth check.
- Variable `ARCTICSHIFT_EXPECTED_ROWS`: exact expected committed records from an independent source-of-truth check.
- Variable `ARCTICSHIFT_E2E_TIMEOUT_MS`: per-job polling timeout; default 45 minutes.
- Variable `ARCTICSHIFT_E2E_ALLOW_DESTRUCTIVE`: must be exactly `true`. This explicit guard prevents accidental execution before the disposable workspace is ready.

The session cookie is highly sensitive. Use a dedicated test user, restrict access to the environment, rotate the cookie after a test campaign, and never put it in repository files or logs. The test runner does not print cookie or webhook-secret values.

## Run

1. Confirm all three pipelines target the disposable installation and destination.
2. Confirm the failure fixture is expected to fail and the cancellation fixture will remain active long enough.
3. In GitHub Actions, run **Live Airbyte acceptance** with the `airbyte-e2e` environment.
4. Save the workflow run URL and JSON summary as the test evidence.
5. Inspect Airbyte job history and webhook delivery history, then inspect ArcticShift job details and `GET /api/jobs/:id/metrics`.

Local execution uses the same environment variables and `npm run test:airbyte:e2e`. It requires Node 20+ and a valid authenticated session cookie.

## Acceptance matrix and evidence

| Scenario | Automated check | Additional real-provider evidence |
|---|---|---|
| Successful migration | Run accepted, terminal `SUCCEEDED`, finish timestamp | Airbyte job details and destination row/count verification |
| Failed migration | Controlled run reaches `FAILED`/`INCOMPLETE`, error summary retained | Airbyte failure reason and fixture failure cause |
| Retry | Failed job retry creates a new local job; same idempotency key replays the same job | Airbyte shows distinct retry job; lineage points to failed parent |
| Cancellation | Cancel endpoint returns 202; reconciled status becomes `CANCELLED` | Airbyte job history confirms cancellation |
| Webhook receiver | Secret-authenticated event accepted; duplicate event is deduplicated; worker invoked | Airbyte webhook delivery history confirms real provider delivery and successful HTTP response |
| Metric accuracy | Persisted observations equal provider job-detail counters; optional expected totals checked | Independently query destination/source counts and bytes where available |
| Recovery | Worker invocation and reconciliation counters captured | Perform the recovery drill below and verify provider/local job correlation |

### Recovery drill (operator-assisted)

A safe recovery test must create an ambiguous submission or missed notification without causing a duplicate real sync. In a staging-only window:

1. Start a long-running disposable sync and capture its local submission and Airbyte job IDs.
2. Temporarily block the staging app's Airbyte egress or interrupt the app process at a controlled point so the provider response cannot be persisted. Do not simulate this by manually deleting database rows.
3. Restore connectivity and invoke the scheduled worker with the CRON secret.
4. Verify the existing provider job is correlated to the original submission, exactly one local job is linked, the reservation becomes `ACCEPTED`, and a second run is not submitted.
5. Repeat with a missed webhook: suppress webhook delivery, allow polling reconciliation to observe the terminal state, then restore delivery and verify the late event cannot regress the terminal state.
6. Retain worker output, provider job history and database audit evidence.

Do not run the recovery fault injection against production. If provider job-list responses do not expose enough connection/time data to correlate uniquely, the expected safe result is an unresolved `UNKNOWN` reservation requiring operator review—not an automatic resubmission.

## Metric accuracy interpretation

- The suite compares ArcticShift's persisted metric observations with the provider job-detail response and can compare configured exact expected byte/row totals.
- Provider counters are not necessarily identical to destination row counts (deduplication, deletes, rejected records, normalization and connector semantics can differ). Record which source-of-truth query is used for expected totals.
- A missing provider counter remains unknown; it is not coerced to zero.
- Attempt and stream counts are reported only when Airbyte supplies those structures. Their absence is not a failed migration and does not establish support for that installation.
- Throughput values derived from successive cumulative counters are estimates, not provider-native instantaneous rates.

## Current execution status

The code and manual workflow are committed, but no real Airbyte Cloud or Self-Managed credentials, test connections, deployed ArcticShift URL, or authenticated test session were supplied to this implementation session. Therefore no live Airbyte migration, real webhook delivery, cancellation, fault-injection recovery drill, or independent data reconciliation is claimed as executed. Run the gated workflow after provisioning the environment above to produce that evidence.
