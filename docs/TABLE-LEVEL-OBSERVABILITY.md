# Table-level migration observability

## What ArcticShift can report today

The migration monitor stores and displays per-stream counters only when the connected Airbyte-compatible service returns attempt-level `streamStats`. Airbyte Cloud's documented public job API provides aggregate job totals and does not guarantee attempt-level or per-table counters; the table adapter is therefore optional and may remain unavailable on Cloud. ArcticShift does not fall back to Airbyte's deprecated Configuration API. The current adapter recognizes:

- `records_emitted`: records read/emitted by the source side of a stream.
- `records_committed`: records committed by the destination side.
- `bytes_emitted` and `bytes_committed`: transferred byte counters when supplied.

The monitor compares successive, recent observations. An increasing `records_emitted` counter is shown as **Reading**; an increasing `records_committed` counter is shown as **Writing**. If counters exist but no recent increase is observable, the UI reports that counters were reported rather than claiming that the table is actively moving. The provider job status determines terminal success/failure.

These are provider observations, not locally generated row counts. Job-wide totals are never distributed across tables. If the provider does not expose stream statistics, the table remains **Table telemetry unavailable**.

## Estimation plan for providers without stream counters

Estimation should be a separate, explicitly labelled capability. It must not replace observed values or silently imply exact completion.

1. **Preflight inventory.** Before starting a run, obtain an estimated row count and/or byte size for each selected table from the most suitable metadata source.
2. **Prefer inexpensive metadata.** Use provider/connector metadata or database catalog statistics first. Examples include PostgreSQL planner statistics, MySQL information-schema table statistics, SQL Server partition statistics, Oracle table statistics, and BigQuery table metadata. These values can be stale or approximate and must be labelled as estimates with their collection time.
3. **Offer exact counts only as an explicit option.** For SQL sources, an opt-in `COUNT(*)` can produce a more reliable denominator, but may scan large tables and add significant source load. Require user confirmation for large tables or estimated expensive scans, and provide a timeout/skip option.
4. **Compare compatible quantities.** For a full-refresh run, compare observed per-table rows committed against a preflight row estimate/count. Do not show a percentage for incremental runs unless the provider supplies a meaningful run-specific expected-change total. Do not mix bytes and rows or compare source table size with compressed/transformed destination bytes.
5. **Show provenance and confidence.** Each estimated denominator should carry `ESTIMATED` or `EXACT_PREFLIGHT` quality, source type, collected-at timestamp and optional confidence/staleness metadata. The UI should say, for example, “about 8,000 rows (catalog estimate)” rather than presenting a false exact total.
6. **Derive table phases from signals.** Keep the state machine evidence-based: Discovered → Reading (emitted counter increasing) → Writing (committed counter increasing) → Completed (provider confirms stream/attempt or job completion); Failed only when the provider reports a failure. If only job-level status is available, show “Job running · table activity unavailable.”
7. **Keep estimates non-blocking.** If a connector cannot provide a safe estimate, skip it and retain the current observed-counter experience. Never allocate a job-wide row/byte total across tables.

## Follow-up implementation work

- Add a preflight estimate endpoint and persisted per-stream estimate record with quality, unit, source and timestamp.
- Implement connector-specific metadata adapters behind the external data-movement service where possible; avoid putting database credentials or direct database connections in the browser.
- Add opt-in exact-count execution for supported SQL connectors with query timeouts and an estimated-cost warning.
- Extend the monitor with estimated total, observed read/write totals, a confidence label and a percentage only when the denominator is compatible and trustworthy.
- Add provider fixture tests for missing, stale, increasing, decreasing and reset counters, plus connector-specific estimate tests.

The current monitor uses circular activity rings only when actual per-stream counters advance, and marks selected streams complete only after the job succeeds. Until the estimation adapters and tests exist, the correct fallback is to show provider-reported per-stream counters and an explicit unavailable state—not a fabricated estimate.
