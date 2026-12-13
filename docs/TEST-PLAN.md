# ArcticShift Verification and Test Plan

## Automated checks
Run from the repository root:

```bash
npm install
npx prisma generate
npm run typecheck
npm test
npx prisma migrate deploy
npm run build
```

The GitHub Actions workflow also provisions PostgreSQL 18 and runs type checking, Prisma migrations, Vitest and a production build.

## Unit tests
- Connector catalogue contains only the curated initial integrations.
- Each supported direction has a JSON starter template.
- Unknown connector IDs return no template.
- Templates contain no real credentials.
- Stream configuration accepts supported full-refresh and incremental modes.
- Incremental modes enforce cursor and primary-key requirements.

## API and authorization tests
- Unauthenticated users cannot access workspace APIs.
- VIEWER cannot create, update or delete integrations/pipelines.
- A user in workspace A cannot read or mutate workspace B resources by substituting IDs.
- Project, source, destination and installation must belong to the active workspace.
- Source and destination must belong to the same project and external installation.
- Invalid connector JSON and incomplete pipeline payloads return structured validation errors.
- Error responses include request IDs and do not disclose raw secrets or upstream payloads.

## Integration test matrix
| Scenario | Expected result |
|---|---|
| Create PostgreSQL source | External resource ID persisted; status remains unverified until a test is available |
| Create BigQuery destination | Resource created with the correct direction and workspace |
| Discover source streams | Source stream list is returned and normalized |
| Empty discovery | Clear actionable error, no pipeline created |
| Create full-refresh pipeline | Explicit selected streams and modes are sent |
| Missing pipeline name | Field-level validation error |
| Missing stream configuration | Validation error before upstream call |
| Run pipeline | Job ID persisted and status visible |
| Poll running job | Latest metrics persisted when upstream supplies them |
| Refresh browser | Historical metrics remain available |
| Delete pipeline | Remote config and local record handled; destination data remains untouched |

## End-to-end demonstration
Use a test PostgreSQL database with:
- public.creditscore — 20,000 rows
- public.purchase_history — 20,000 rows

Create a BigQuery dataset in a region compatible with the chosen execution service and connector. Configure a PostgreSQL source and BigQuery destination, discover both streams, select Full Refresh – Overwrite for the initial empty destination, run the pipeline and independently verify destination row counts.

Record:
- UTC timestamp and run ID.
- Connector names and versions.
- Selected streams and sync modes.
- Job terminal status.
- Rows and bytes reported by the service.
- Destination row counts.
- Any warnings or failed checks.

Do not report expected rows or estimated throughput as measured results.

## Manual UI checks
- Navbar remains visible while scrolling and stays on one row.
- Sidebar and navbar are consistent on authenticated pages including Documentation.
- Connector dropdown contains only curated integrations.
- Source and destination switch updates the matching JSON example.
- JSON reset and copy controls work.
- Unresolved placeholders are rejected before submission.
- Errors appear next to the relevant form/action.
- Docs links navigate to the relevant in-app sections.
- Tables and forms remain usable at supported desktop/tablet widths.
- Recent run history shows the last five executions and the JSON pipeline report contains only reported metrics.

## Release evidence
Attach CI run URL, test summary, destination verification query output, screenshots and known limitations.
