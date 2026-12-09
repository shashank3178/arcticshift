# ArcticShift — University Major Project Report

## Project title
**ArcticShift: A Multi-Tenant Data Integration and Pipeline Orchestration Platform**

## Abstract
ArcticShift is a web-based data integration management platform that helps teams organize database and warehouse connections, configure replication pipelines, initiate synchronization jobs and inspect execution metrics. It provides workspace and project boundaries, connector configuration, stream discovery, pipeline lifecycle management and job monitoring through a single application.

The platform integrates with an external data execution service for connector runtime and data transfer. ArcticShift manages the application-side configuration, orchestration workflow, workspace resources and observability; it does not claim to implement every database driver or transfer engine itself.

## Problem statement
Organizations frequently move data between operational databases, cloud storage and analytical warehouses. Configuration is distributed across connector consoles, pipeline settings and job-monitoring interfaces. This creates onboarding friction, inconsistent configuration and limited visibility for users who are not specialists in each connector.

## Objectives
- Provide one workspace to manage projects, source/destination integrations and pipelines.
- Make connector setup understandable through direction-specific JSON examples and replaceable placeholders.
- Discover source streams and configure explicit replication modes.
- Manage pipeline creation, editing, rediscovery, execution and deletion.
- Persist job history and report metrics supplied by the execution service.
- Enforce workspace-level authorization and protect connector credentials.
- Provide task-oriented documentation and repeatable migration demonstrations.

## Scope and boundaries
**Included:** authentication, workspace membership, project management, integration metadata, service installations, connector configuration, stream discovery, pipeline orchestration, job monitoring, persisted metrics, audit events and documentation.

**External dependency:** the connected data execution service performs the actual source/destination connector operations and data transfer. Connector availability, supported fields and execution metrics depend on that service and connector versions.

## Architecture
- **Frontend:** Next.js 15, React 19, TypeScript and Tailwind CSS.
- **Application/API:** Next.js App Router route handlers and server-side validation.
- **Persistence:** PostgreSQL 18 through Prisma ORM.
- **Authentication:** Auth0 session integration.
- **Execution integration:** authenticated REST API client for the connected data service.
- **Monitoring:** persisted job runs and time-series metric samples.
- **Testing:** Vitest, TypeScript checks, Prisma migration validation and GitHub Actions CI.

## Core data flow
1. A user signs in and selects a workspace.
2. The user creates a project and registers a service installation.
3. The user configures a source and destination connector.
4. ArcticShift requests source stream discovery.
5. The user selects streams and sync modes and creates a pipeline.
6. The connected execution service runs the job.
7. ArcticShift records job status and metrics returned by the service.
8. The user verifies destination data independently.

## Main entities
User, Organization (workspace), OrganizationMember, Project, EngineInstallation, Integration, Pipeline, JobRun, JobMetricSample, AuditEvent and Notification.

## Distinctive contribution
The project combines tenant-aware resource organization with connector configuration, pipeline lifecycle operations and persisted operational metrics. Its curated connector setup workflow provides direction-specific starter JSON and task-oriented documentation, reducing the need for users to construct connector payloads from scratch.

## Evaluation methodology
Evaluate the platform with a reproducible PostgreSQL-to-BigQuery scenario using two sample tables, each containing 20,000 rows. Record connector creation, stream discovery, pipeline configuration, execution outcome, reported row/byte metrics and independent destination verification. Include screenshots and sanitized logs with the final submission.

## Limitations
- Connector templates are starter examples and must be checked against the actual connector specification and version.
- A connector resource being created does not prove that database credentials have been tested.
- Live metrics are only as complete as the execution service's job API.
- A successful pipeline configuration does not guarantee a successful transfer; network reachability and database permissions remain external prerequisites.
- The project is not production-certified until the security and end-to-end test plan is completed.

## Future work
Data lineage visualization, schema drift alerts, data quality checks, run comparisons, richer PDF/CSV migration reports, data-quality rules, schema-drift alerts, granular role permissions and automated end-to-end connector tests.

## Evidence to attach
- Architecture diagram and entity relationship diagram.
- Screenshots of workspace, integration configuration, stream selection and pipeline monitoring.
- Test run output and CI result.
- Destination-side SQL verification.
- Security test results and known limitations.
