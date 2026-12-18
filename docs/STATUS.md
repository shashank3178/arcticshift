# Implementation status

## Implemented

- Auth0 sign-in and protected application routes.
- Workspace creation, switching, renaming and guarded deletion.
- Workspace-scoped membership and role checks.
- Projects, installation records, integrations, pipeline definitions and job history.
- Encrypted installation credentials and server-side token handling.
- Source and destination resource creation through supported public endpoints.
- Workspace-scoped connector definitions and stream discovery.
- Stream selection, sync modes, schedule and namespace configuration.
- Pipeline rename, remote deletion, run-now and rediscovery workflow.
- Live job polling with persisted cumulative byte/row counters and timestamped samples.
- Inline indeterminate pipeline progress, circular table activity indicators and provider-backed row/byte activity history.
- In-app documentation at /docs and an expanded repository README.

## Important limitations

- Connector configuration schemas are rendered when specification metadata is available; otherwise JSON configuration may be required.
- Resource creation does not prove the external database credentials work. A real sync is required to validate the complete source-to-destination path.
- Aggregate job metrics depend on fields returned by the configured job API; extracted/committed totals may arrive in completion webhooks. Per-table metrics depend on optional stream-level provider statistics. Missing values remain unavailable.
- The job status endpoint does not provide a dependable total expected row count. Exact in-progress percentages are not available from this contract.
- Physical database and per-object sizes require connector-specific metadata or SQL queries with suitable permissions. They are not guessed from transfer counters.
- Hosted execution cannot reach a database bound only to a developer machine's localhost.
- Live authentication and data movement still require valid credentials, reachable databases and deployment-level verification.

## Acceptance checklist

1. Configure a workspace and installation.
2. Verify the installation can access the configured external workspace.
3. Create source and destination integrations in one project.
4. Run a non-production sync and inspect destination records.
5. Confirm the job API reports row/byte metrics where supported.
6. Refresh the monitor and confirm historical counters and samples remain visible.
7. Rename a pipeline and confirm the remote connection name changes.
8. Delete a disposable pipeline and confirm the destination data remains.
9. Test workspace switching and verify cross-workspace resources remain inaccessible.
