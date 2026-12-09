# API reliability audit

## Reliability rules implemented

| Area | Risk | Current behavior |
|---|---|---|
| Workspace isolation | Cross-workspace resource access | Every route resolves the active membership server-side and scopes queries by workspace ID. |
| Credential handling | Secrets exposed to browser or logs | Installation credentials are encrypted at rest; API calls run server-side and errors are redacted. |
| Connector lifecycle | Resource creation mistaken for a successful database test | Newly created integrations remain unverified until a real connectivity check or sync confirms operation. |
| Pipeline configuration | Invalid stream identity or sync mode | Stream identity and sync configuration are built separately with explicit combined sync modes. |
| Duplicate syncs | Repeated clicks start parallel jobs | The run route checks for pending/running jobs and returns a conflict with the existing job reference. |
| Job monitoring | Poll failure overwrites last known state | Polling preserves the last saved state and counters when the upstream service is unavailable. |
| Metric history | Browser refresh loses chart samples | Cumulative counters and timestamped samples are stored in PostgreSQL. |
| Destructive actions | Local record removed while remote object remains | Pipeline deletion calls the remote delete first and only removes local history after success. |

## Public API contract assumptions

The implementation uses public resource endpoints for token exchange, workspace discovery, source and destination creation, connection creation/update/deletion, job start and job retrieval. Hosted and self-managed deployments use different API base URLs. The deprecated internal configuration API is not used.

The connection creation contract requires sourceId and destinationId. Stream configurations carry a stream identity and a corresponding configuration object. Schedule cron expressions are interpreted as UTC and the service's recurring schedule frequency is limited to hourly or slower. Connector-specific support varies.

## Verification status

Repository edits do not provide access to the developer's local PostgreSQL, Auth0 tenant, service credentials or external database network. Therefore live connector creation, real database authentication and end-to-end syncs must be verified in a non-production workspace after deployment. A successful TypeScript build or unit test is not proof of live connectivity.

## Remaining operational considerations

- Installation credential rotation and full connector configuration editing require additional UX and safe secret-preservation handling.
- Self-managed installations require authenticated API access and HTTPS outside localhost.
- Production deployments should enforce an operator-managed egress allowlist and secure private-network routing.
- A generic database-size estimate is intentionally not shown. Accurate sizes need connector-specific queries and permissions.
