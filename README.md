<p align="center"><img src="public/arcticshift-horizontal-color.svg" alt="ArcticShift" width="320"></p>

# ArcticShift

**A multi-tenant data integration platform for configuring connectors, orchestrating ETL/ELT pipelines, and monitoring data movement.**

ArcticShift provides a workspace-oriented application for connecting data sources to destinations, selecting objects to replicate, scheduling syncs, and reviewing job activity. Connector execution is delegated to a separately deployed data-movement service; ArcticShift stores the project, integration, pipeline, access-control and operational metadata around that service.

## Capabilities

- Multiple isolated workspaces per user, membership roles and workspace switching.
- Projects that group source and destination integrations and pipelines by team or business domain.
- Hosted or self-managed data-movement installations, authenticated with API application credentials and a workspace ID.
- Source connectors for databases, SaaS APIs, files and other supported systems, plus destination connectors for databases, warehouses, lakes and other supported systems.
- Stream/object discovery, stream selection, sync-mode configuration, namespace and schedule settings.
- Pipeline rename and deletion, rediscovery workflow, job history and live monitoring.
- Auth0 authentication, workspace-scoped authorization, encrypted installation credentials and server-side API access.

## Architecture and ETL/ELT flow

    Source database / SaaS API / file system
                    |
                    v
             Source connector
                    |
             Schema discovery
                    |
                    v
            Pipeline configuration
        (streams, modes, cursor, keys,
          namespace and schedule)
                    |
                    v
          Destination connector
                    |
                    v
       Database / warehouse / data lake

ArcticShift is the management and orchestration layer. The external data-movement service performs extraction, loading and connector-specific execution. Creating a pipeline only creates its configuration; data moves when a sync job is run or a schedule triggers it.

Supported modes depend on connector capabilities:
- Full refresh + append reads the selected stream and appends records; repeated runs may create duplicates.
- Full refresh + overwrite replaces the destination stream contents with the latest snapshot.
- Incremental + append uses a cursor to read new or changed records and appends them.
- Incremental + deduplicated history uses cursor and primary-key semantics where supported.

Incremental modes require a valid cursor unless one is source-defined. Deduplicated modes require a suitable primary key. Always review overwrite behavior before running production migrations.

## Technology stack

| Area | Technology |
|---|---|
| Web | Next.js 15, React, TypeScript |
| Styling | Tailwind CSS and ArcticShift design tokens |
| Authentication | Auth0 |
| Application database | PostgreSQL 18 |
| ORM | Prisma 6 |
| API integration | Server-side REST client |
| Validation | Zod |
| Tests | Vitest |
| CI | GitHub Actions |

The application database is separate from source and destination databases. It stores users, workspaces, memberships, projects, installations, integrations, pipeline definitions, job snapshots, metric samples and audit events. Source/destination data is not copied into the ArcticShift application database.

## Local development

### Prerequisites
- Node.js 20 or later
- npm
- PostgreSQL 18
- An Auth0 application
- A hosted or self-managed data-movement installation and API credentials for end-to-end tests

### 1. Clone and install

    git clone https://github.com/shashank3178/arcticshift.git
    cd arcticshift
    npm ci

### 2. Create the application database

    CREATE ROLE arcticshift LOGIN PASSWORD 'replace-with-a-strong-password';
    CREATE DATABASE arcticshift OWNER arcticshift;

### 3. Configure environment

Copy .env.example to .env and configure DATABASE_URL, Auth0 settings and APP_ENCRYPTION_KEY. The encryption key must be 32 cryptographically random bytes encoded as 64 hexadecimal characters. Keep it stable across deployments: changing it without re-encrypting saved credentials prevents the application from decrypting existing installation secrets.

Never commit environment files or share database passwords, API secrets or encryption keys.

### 4. Migrate and start

    npx prisma generate
    npx prisma migrate deploy
    npm run dev

Open http://localhost:3000, sign in, create a workspace and follow the in-app documentation at /docs.

## End-to-end setup

1. Create a workspace in ArcticShift.
2. Add an installation under Connections. Provide API application credentials and the external workspace ID.
3. Test connectivity. This validates API access, not every connector's database login.
4. Create a project.
5. Add a source integration and a destination integration in the same project and external workspace.
6. Configure connector credentials and create both resources.
7. Create a pipeline, discover streams, select objects and configure sync modes.
8. Create the pipeline and start its first run.
9. Monitor provider-reported job status, records, bytes, elapsed time and per-table counters when the provider exposes them.
10. Verify destination tables, schemas and row counts independently in the destination system.

A hosted worker cannot connect to a database listening only on localhost on a developer's computer. Use a network-reachable database, a supported private network connection, or run the data-movement service inside the database network.

## Metrics and progress

The connected job API can report aggregate bytes, rows, status, start time and duration. Airbyte notifications can provide extracted and committed totals when webhook delivery is configured. ArcticShift persists provider observations in PostgreSQL so the job history survives browser refreshes. The monitor does not display derived throughput or ETA. Per-table counters are displayed only when the provider returns stream-level statistics.

A reliable total expected row count is not generally available from a job status response. Therefore an exact percentage is not shown while a sync is running; the progress indicator is indeterminate until the job succeeds. Bytes transferred are a job metric, not necessarily the physical size of the entire source database. Exact database/object sizes require connector-specific metadata access or database-specific queries and privileges; no generic estimate is invented.


## Durable sync submission reliability

Every manual run and retry first creates a durable, organization-scoped `SyncSubmission` reservation in PostgreSQL while holding a pipeline row lock. The provider call happens only after that reservation commits; the database transaction is not held open during network I/O.

Submission states:
- `SUBMITTING`: reservation committed and provider submission is in progress (or the process stopped before recording its outcome).
- `ACCEPTED`: provider job ID and local `JobRun` are durably linked.
- `REJECTED`: provider definitively rejected the request, or an administrator verified that no provider job was created.
- `UNKNOWN`: timeout, network failure, missing provider job ID, or post-acceptance persistence failure left the outcome ambiguous.

A pipeline cannot receive another sync while a `SUBMITTING` or `UNKNOWN` reservation exists. Reusing the same organization-scoped idempotency key returns the accepted job or the unresolved state; it never repeats the provider POST. A partial unique PostgreSQL index provides a second guard against multiple unresolved reservations for one pipeline.

The scheduled observability worker reconciles stale reservations. If a provider job ID was received, it reads that job; otherwise it queries the provider's connection-scoped job list and recovers only a single uniquely matching job with an explicit matching connection ID and a compatible creation time. Zero or multiple matches remain `UNKNOWN`; ArcticShift deliberately does not guess or automatically resubmit.

- Read a reservation: `GET /api/sync-submissions/{submissionId}` (workspace-scoped).
- Administrator recovery: `POST /api/sync-submissions/{submissionId}/resolve` (OWNER/ADMIN only).
  - Supply `{"outcome":"provider_job_found","externalJobId":"..."}` when the provider console identifies the job; the worker verifies the job's connection before attaching it.
  - Supply `{"outcome":"provider_job_not_created","confirmation":"I_VERIFIED_NO_PROVIDER_JOB_EXISTS"}` only after checking the provider console. This audited action releases the pipeline reservation so a new request with a new idempotency key can be made.

A timeout is never treated as proof that the provider rejected the request. A manual clear is an explicit administrator attestation, not an automatic retry. The worker schedule and `CRON_SECRET` must be active for automated recovery.

## Production deployment

ArcticShift ships a standalone Next.js container and a separate one-shot Prisma migration target. This keeps schema changes out of application startup and lets a release pipeline fail before switching traffic if migrations fail.

### Required runtime secrets

- `DATABASE_URL`: production PostgreSQL runtime connection string (use TLS, a pooled endpoint where available, and a least-privilege application role).
- `DIRECT_URL`: direct, non-pooled PostgreSQL connection string used by Prisma CLI migrations.
- `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`: production Auth0 application settings.
- `APP_BASE_URL`: public HTTPS origin of this deployment.
- `APP_ENCRYPTION_KEY`: stable 32-byte hex key. Back it up in the deployment secret manager; losing it makes stored connector credentials unrecoverable.
- `CRON_SECRET`: high-entropy secret used to authenticate the scheduled observability worker.

Never use the Docker build placeholders as runtime configuration. Inject actual values through your platform's secret manager. Do not expose `APP_ENCRYPTION_KEY`, Auth0 secrets, database credentials or `CRON_SECRET` to browser/client variables.

### Build and release

    docker build --target migrator -t arcticshift-migrate .
    docker run --rm --env-file .env.production arcticshift-migrate
    docker build --target runner -t arcticshift:release .
    docker run -d --name arcticshift -p 3000:3000 --env-file .env.production arcticshift:release

Run the migration image as a one-off release step against the target database before routing traffic to the new application image. Keep the migration and application image built from the same commit. Use your platform's rolling/blue-green deployment and rollback controls; database migrations should be reviewed for backward compatibility before rolling back application code.

The container exposes `/api/health`, which returns HTTP 200 only when PostgreSQL is reachable and HTTP 503 when the database check fails. Configure the platform's readiness/liveness probe to use this endpoint. The app runs as a non-root user and uses Next.js standalone output.

### Scheduled reconciliation

The checked-in `vercel.json` schedules `/api/internal/observability/worker` every minute on Vercel. On other platforms, configure an equivalent scheduler to send an authenticated POST or GET with:

    Authorization: Bearer $CRON_SECRET

The worker reconciles active jobs, processes the webhook inbox and applies retention. Ensure the scheduler does not overlap runs excessively; monitor worker latency and webhook backlog.

### Production acceptance before customer traffic

1. Confirm TLS database connectivity, backups and a tested restore.
2. Apply migrations using the migrator target and confirm the application starts healthy.
3. Configure Auth0 callback/logout URLs for the exact HTTPS origin.
4. Register the worker schedule and verify an authenticated request succeeds while an unauthenticated request receives 401.
5. Configure an Airbyte installation, test connectivity and register the generated webhook URL in Airbyte.
6. Run a disposable source-to-destination migration; verify source, destination, selected streams, row counts and schema independently.
7. Force a controlled failure, verify the terminal state and retry lineage, and confirm a repeated idempotency key does not create a second local run.
8. Verify workspace isolation using two separate organizations and test writer/viewer permissions.
9. Verify provider-specific stream and attempt metrics from real Cloud and Self-Managed response fixtures. Missing provider metrics must remain explicitly unavailable.
10. Set alerting for health failures, stale active jobs, worker failures, unprocessed webhook backlog, database saturation and provider API error rates.

A green GitHub Actions build validates the code and disposable PostgreSQL migrations; it does not deploy the application or prove a live Airbyte migration. Do not direct production traffic to this release until the acceptance steps above pass.

## Documentation

- In-app guide: /docs
- Architecture: docs/ARCHITECTURE.md
- Setup: docs/SETUP.md
- Application REST API: docs/API.md
- Integration API notes: docs/ENGINE-API.md
- Reliability audit: docs/API-RELIABILITY-AUDIT.md
- Vercel deployment: docs/VERCEL-DEPLOYMENT.md
- Table-level observability and estimation plan: docs/TABLE-LEVEL-OBSERVABILITY.md
- Phase 3 submission reliability: docs/PHASE-3-SUBMISSION-RELIABILITY.md
- Phase 4 alerts and migration intelligence: docs/PHASE-4-ALERTS-INTELLIGENCE.md
- Verification status: docs/STATUS.md

## Tests and CI

    npm run typecheck
    npm test
    npm run build

GitHub Actions runs dependency installation, type checking, Prisma migration validation, tests and a production build. A green CI run does not replace testing with valid Auth0, database and connector credentials in a real deployment.

## Important limitations

- Connector support and configuration fields depend on the connected deployment and connector version.
- A JSON configuration fallback may be needed when connector specification metadata is unavailable.
- Discovery and sync duration depend on network connectivity, database permissions, data volume and connector behavior.
- Live metrics are displayed only when the connected service returns them; unavailable fields remain unavailable rather than being estimated.
- Deleting a pipeline removes its remote connection configuration and local job history, but does not delete data already written to a destination.


## University and portfolio deliverables

- [University project report](docs/UNIVERSITY-PROJECT-REPORT.md)
- [Security threat model](docs/SECURITY-THREAT-MODEL.md)
- [Verification and test plan](docs/TEST-PLAN.md)
- [Live demonstration runbook](docs/DEMO-RUNBOOK.md)
- [Resume and academic summary](docs/RESUME-AND-ACADEMIC-SUMMARY.md)
- [Architecture diagrams and data model](docs/ARCHITECTURE-DIAGRAM.md)
- [University presentation outline](docs/PROJECT-PRESENTATION.md)

The curated connector catalogue focuses on PostgreSQL, MySQL, SQL Server, Oracle, BigQuery and Databricks. Google Cloud Storage is not currently included. Databricks Free Edition is intended for learning and non-commercial experimentation and has usage limits; confirm that the selected connector's authentication and network requirements are supported before using it. The JSON examples are starter templates; always validate against the installed connector's published specification and version. Connector creation is not equivalent to a successful database login test.


## Operational implementation notes

- [Phase 3 — Durable sync submission reliability](docs/PHASE-3-SUBMISSION-RELIABILITY.md)
- [Phase 4 — Alerts and migration intelligence](docs/PHASE-4-ALERTS-INTELLIGENCE.md)
- [Phase 5 — Real Airbyte end-to-end validation](docs/PHASE-5-E2E-VALIDATION.md)


## Production deployment

The production Docker Compose stack, automatic HTTPS reverse proxy, immutable-image deployment workflow, database migrations, scheduled observability worker, backups, restore and rollback runbooks are documented in [Phase 6 — Production deployment](docs/PHASE-6-PRODUCTION-DEPLOYMENT.md). Provision the host and configure production secrets before triggering the protected deployment workflow.
