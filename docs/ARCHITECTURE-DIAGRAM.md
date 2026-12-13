# ArcticShift Architecture Diagrams

## Runtime architecture

```mermaid
flowchart LR
  U[User / Browser] -->|Auth0 session| APP[Next.js App Router]
  APP --> API[Server API routes]
  API --> AUTH[Workspace authorization]
  API --> DB[(PostgreSQL 18 / Prisma)]
  API -->|OAuth/API token| EXEC[Connected execution service]
  EXEC --> SRC[(Source database)]
  EXEC --> DST[(Destination warehouse)]
  EXEC --> JOB[Job status and metrics]
  JOB --> API
  API --> DB
  APP -->|Poll status| API
```

## Data pipeline lifecycle

```mermaid
flowchart TD
  W[Select workspace] --> P[Create project]
  P --> I[Register service installation]
  I --> S[Configure source]
  I --> D[Configure destination]
  S --> DISC[Discover source streams]
  D --> DISC
  DISC --> CFG[Select streams and sync modes]
  CFG --> PIPE[Create pipeline]
  PIPE --> RUN[Start job]
  RUN --> MON[Poll and persist job metrics]
  MON --> VERIFY[Verify destination data]
```

## Tenant-aware data model

```mermaid
erDiagram
  USER ||--o{ ORGANIZATION_MEMBER : joins
  ORGANIZATION ||--o{ ORGANIZATION_MEMBER : has
  ORGANIZATION ||--o{ PROJECT : owns
  ORGANIZATION ||--o{ ENGINE_INSTALLATION : owns
  ORGANIZATION ||--o{ INTEGRATION : owns
  PROJECT ||--o{ INTEGRATION : groups
  ENGINE_INSTALLATION ||--o{ INTEGRATION : hosts
  PROJECT ||--o{ PIPELINE : groups
  INTEGRATION ||--o{ PIPELINE : source
  INTEGRATION ||--o{ PIPELINE : destination
  PIPELINE ||--o{ JOB_RUN : executes
  JOB_RUN ||--o{ JOB_METRIC_SAMPLE : samples
  ORGANIZATION ||--o{ AUDIT_EVENT : records
  USER ||--o{ AUDIT_EVENT : performs
```

## Responsibility boundaries
- ArcticShift owns workspace identity, application authorization, project/integration metadata, pipeline configuration, job history and user-facing observability.
- The connected execution service owns connector runtime and actual data movement.
- Source and destination systems own their data, permissions, availability and network access.
- Reported transfer metrics are sourced from the execution service; missing values are not fabricated.
