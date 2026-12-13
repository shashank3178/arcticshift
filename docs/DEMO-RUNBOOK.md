# ArcticShift University Demonstration Runbook

## Demonstration goal
Show a complete data movement workflow from PostgreSQL to BigQuery and explain the application architecture, security boundaries and operational metrics.

## Before the demonstration
- Start the application and confirm PostgreSQL 18 is reachable.
- Sign in with an account that has workspace OWNER or ADMIN permissions.
- Create an external service installation and verify its API connectivity.
- Ensure the PostgreSQL source is reachable by the configured execution worker.
- Create a BigQuery dataset and a service account with least-privilege access.
- Prepare public.creditscore and public.purchase_history with 20,000 rows each.
- Ensure the BigQuery destination dataset is empty or dedicated to the demo.

## Walkthrough
1. **Workspace:** show workspace selection and project grouping.
2. **Installation:** show the connected service installation and its connectivity status.
3. **Source:** create a PostgreSQL source using the JSON starter example; replace placeholders with actual values.
4. **Destination:** create a BigQuery destination using its direction-specific JSON example.
5. **Streams:** discover public.creditscore and public.purchase_history.
6. **Pipeline:** create a named pipeline and select Full Refresh – Overwrite for each stream.
7. **Execution:** run the pipeline and open the job monitor.
8. **Metrics:** explain only rows/bytes/duration actually returned by the job API.
9. **Verification:** run destination-side SQL and show the row counts.
10. **Reporting:** export the pipeline JSON report and explain the recent-run comparison.
11. **Documentation:** open the connector reference and troubleshooting sections.

## Destination verification example
Use the dataset and table names actually produced by the connector. A generic BigQuery check is:

```sql
SELECT COUNT(*) AS row_count FROM `<PROJECT_ID>.<DATASET_ID>.creditscore`;
SELECT COUNT(*) AS row_count FROM `<PROJECT_ID>.<DATASET_ID>.purchase_history`;
```

Connector namespace and table naming rules can change the final table path; inspect the destination catalog before running the queries.

## Screenshots to capture
- Workspace and project overview.
- PostgreSQL source JSON with all secrets masked.
- BigQuery destination JSON with credentials masked.
- Discovered streams and selected modes.
- Pipeline route and configuration.
- Successful job monitor and actual metrics.
- Destination SQL results.
- CI test summary.

## Demo safety
Never display real passwords, private keys, access tokens, full connection strings or personal data. Use synthetic sample rows and a dedicated demo workspace.
