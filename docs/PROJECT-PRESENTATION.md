# ArcticShift — University Project Presentation Outline

## Slide 1 — Title
ArcticShift: A Multi-Tenant Data Integration and Pipeline Orchestration Platform

## Slide 2 — Problem
Data teams configure source databases, destination warehouses and replication workflows across separate tools. This creates setup friction and makes execution status difficult to follow.

## Slide 3 — Proposed solution
A single workspace for project organization, connector setup, stream discovery, pipeline orchestration and job monitoring.

## Slide 4 — Architecture
Show the runtime architecture diagram from ARCHITECTURE-DIAGRAM.md. Explain that ArcticShift manages configuration/orchestration while the connected execution service runs connector jobs.

## Slide 5 — Main modules
Authentication, workspaces, projects, installations, integrations, stream discovery, pipelines, activity monitoring and documentation.

## Slide 6 — Connector setup
Demonstrate the curated connector catalogue and direction-specific JSON starter templates. Explain why connector-specific schemas and versions remain authoritative.

## Slide 7 — Pipeline lifecycle
Show source → selected streams → sync modes → destination → job run.

## Slide 8 — Monitoring and verification
Show actual job status, rows/bytes reported by the service and destination-side row-count verification. Do not use estimated metrics as measured results.

## Slide 9 — Security and testing
Explain workspace membership checks, encrypted installation credentials, server-side validation, error redaction and the planned negative tests for tenant isolation.

## Slide 10 — Results, limitations and future work
Present measured PostgreSQL-to-BigQuery results. State connector and network dependencies. Future work: schema drift alerts, data-quality rules, lineage history and exportable migration reports.

## Suggested live demonstration
Use docs/DEMO-RUNBOOK.md and synthetic data in public.creditscore and public.purchase_history. Mask credentials in every screenshot.
