# Architecture

ArcticShift is a multi-tenant data integration platform. Browser requests use same-origin Next.js route handlers. Handlers authenticate the Auth0 session, resolve the selected workspace membership on the server, validate input, and then call Prisma and the isolated data-service adapter.

## Trust boundaries

- **Browser:** receives application data and submits validated user intent. Connector credentials and service client secrets are never returned to the browser.
- **Next.js server:** enforces workspace membership and role checks, encrypts installation credentials, calls the external service and persists operational snapshots.
- **ArcticShift PostgreSQL:** stores users, workspaces, memberships, projects, installations, integrations, pipeline metadata, job state, metric samples and audit events.
- **External execution service:** owns connector runtime, source extraction, destination loading, stream discovery and sync execution.
- **Source/destination systems:** retain the business data. Their content is not stored in the ArcticShift application database.

## Data model

An organization is presented as a workspace. A project belongs to one workspace. An installation stores the endpoint, external workspace identifier and encrypted application credentials. Integrations refer to a source or destination resource created in that installation. A pipeline binds a source integration to a destination integration. JobRun records each sync, while JobMetricSample stores timestamped cumulative counters for historical charts.

## Isolation

Every application API resolves the active workspace from a server-side cookie only after validating that the signed-in user is a member. Resource queries include the workspace ID. Workspace switching validates membership before changing the cookie. Destructive actions additionally enforce roles and dependency checks.

## Metrics

The job adapter stores cumulative bytes and rows only when the external job API reports them. Historical samples are retained for 24 hours and the monitor renders the latest 60. Throughput is derived from successive samples and actual elapsed time. The job API does not provide a trustworthy expected total for all source rows; an in-progress percentage is therefore not fabricated.
