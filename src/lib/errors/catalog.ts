export type ErrorGuide = { title: string; explanation: string; checks: string[]; retryable: boolean };

export const errorGuides: Record<string, ErrorGuide> = {
  VALIDATION_ERROR: {
    title: 'Some required information is missing or invalid',
    explanation: 'The request did not pass ArcticShift input validation. The operation was rejected before the connected service was called.',
    checks: ['Review the field-level validation details.', 'Confirm names contain the required number of characters.', 'Check that each selected stream has an explicit supported sync mode.'],
    retryable: false,
  },
  WORKSPACE_REQUIRED: {
    title: 'External service workspace is not configured',
    explanation: 'The installation needs an external workspace ID before connector resources can be created.',
    checks: ['Open Connections.', 'Edit or recreate the installation with the correct external workspace ID.', 'Return to Integrations and retry.'],
    retryable: false,
  },
  DATA_RESOURCE_CREATE_FAILED: {
    title: 'The connector service rejected the resource',
    explanation: 'The connected service could not create the source or destination resource.',
    checks: ['Verify the connector type and its version-specific configuration schema.', 'Check database host reachability and TLS settings.', 'Confirm the database account has the required permissions.'],
    retryable: true,
  },
  DATA_DISCOVERY_FAILED: {
    title: 'Stream discovery did not complete',
    explanation: 'The connected service did not return a usable source stream catalog.',
    checks: ['Confirm the source connector is available.', 'Check schema and table privileges.', 'Confirm source and destination belong to the same project and installation.', 'Retry discovery after a schema refresh.'],
    retryable: true,
  },
  INVALID_STREAM_CONFIGURATION: {
    title: 'A stream configuration is incomplete',
    explanation: 'At least one selected stream has an unsupported mode or missing cursor/primary-key configuration.',
    checks: ['Select at least one stream.', 'Choose a sync mode supported by that stream.', 'For incremental modes, configure a valid cursor and primary key when required.'],
    retryable: false,
  },
  DATA_CONNECTION_CREATE_FAILED: {
    title: 'The pipeline service rejected the connection',
    explanation: 'The connected service did not accept the requested pipeline configuration.',
    checks: ['Review stream sync modes and namespace settings.', 'Confirm source and destination compatibility.', 'Check connector health and service workspace permissions.'],
    retryable: true,
  },
};
