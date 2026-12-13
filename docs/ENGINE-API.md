# External data-service API integration

The adapter uses the supported public REST API of the configured data-movement service. The hosted base URL is supplied by the service provider; authenticated self-managed deployments use their public API path, normally ending in /api/public/v1.

## Authentication

The installation stores an application client ID and client secret encrypted with AES-256-GCM. The server exchanges those credentials at POST /applications/token using the client-credentials grant. Tokens are cached only until shortly before expiry, concurrent token requests are coalesced, and a single 401 response triggers one token refresh and retry. Secrets and token-like values are redacted from upstream error messages.

## Resources and workflows

- Workspace discovery and connector definition listing are scoped to the configured external workspace.
- Source resources are created through POST /sources.
- Destination resources are created through POST /destinations.
- A connection is created through POST /connections with sourceId, destinationId, schedule, namespace and stream configuration.
- Sync jobs are started through POST /jobs with connectionId and jobType=sync.
- Job status is retrieved through GET /jobs/{jobId}.
- Connection names are updated with PATCH /connections/{connectionId}; deletion uses DELETE /connections/{connectionId}.

## Stream configuration

A configured stream identifies its stream name and optional namespace separately from its sync configuration. The configuration carries a combined sync mode enum, optional cursor field and primary key. Incremental modes require a usable cursor unless the source defines one. Deduplicated modes require an appropriate primary key. Stream configuration updates must include the full desired set because the public connection update endpoint replaces the supplied stream configuration set.

## Operational limitations

The public API does not provide the legacy connector check-connection operation or a universal standard-connector specification lookup. Creating a connector resource therefore does not prove that its database credentials can successfully read or write. Connector-specific JSON configuration may be required where schema metadata is unavailable. A real non-production sync is the end-to-end validation.

The job status API reports cumulative bytes transferred, rows synced, job status, start time and duration where supported. It does not reliably expose the total expected row count. Database physical size is not a universal job metric and requires connector-specific database queries or metadata permissions.
