export type ConnectorDirection = 'SOURCE' | 'DESTINATION';

export type ConnectorTemplate = {
  id: string;
  name: string;
  category: 'Database' | 'Warehouse' | 'Cloud storage';
  directions: ConnectorDirection[];
  source?: Record<string, unknown>;
  destination?: Record<string, unknown>;
  note: string;
};

// These are starter examples, not substitutes for the selected connector's published
// specification. Keep field names aligned with the upstream connector version in use.
export const connectorTemplates: ConnectorTemplate[] = [
  { id: 'postgres', name: 'PostgreSQL', category: 'Database', directions: ['SOURCE', 'DESTINATION'], note: 'Use a database user limited to the required schema and tables. PostgreSQL destinations are configured for typed final tables (not legacy raw-only mode), preserving source field names where supported. Airbyte metadata columns such as _airbyte_meta and _airbyte_extracted_at remain intentionally for lineage and row-quality diagnostics.', source: { host: '<DATABASE_HOST>', port: 5432, database: '<DATABASE_NAME>', username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', schema: 'public', ssl_mode: { mode: 'require' }, tunnel_method: { tunnel_method: 'NO_TUNNEL' } }, destination: { host: '<DATABASE_HOST>', port: 5432, database: '<DATABASE_NAME>', username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', schema: 'public', ssl_mode: { mode: 'require' }, tunnel_method: { tunnel_method: 'NO_TUNNEL' } } },
  { id: 'mysql', name: 'MySQL', category: 'Database', directions: ['SOURCE', 'DESTINATION'], note: 'Grant only the required database and table privileges.', source: { host: '<DATABASE_HOST>', port: 3306, database: '<DATABASE_NAME>', username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', ssl: true }, destination: { host: '<DATABASE_HOST>', port: 3306, database: '<DATABASE_NAME>', username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', ssl: true } },
  { id: 'mssql', name: 'Microsoft SQL Server', category: 'Database', directions: ['SOURCE', 'DESTINATION'], note: 'Confirm TLS and the SQL Server database/schema permissions.', source: { host: '<HOST>,<PORT>', database: '<DATABASE_NAME>', username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', schema: 'dbo', encrypt: true }, destination: { host: '<HOST>,<PORT>', database: '<DATABASE_NAME>', username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', schema: 'dbo', encrypt: true } },
  { id: 'oracle', name: 'Oracle', category: 'Database', directions: ['SOURCE', 'DESTINATION'], note: 'Use the service name and a least-privilege Oracle account.', source: { host: '<HOST>', port: 1521, username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', database: '<SERVICE_NAME>' }, destination: { host: '<HOST>', port: 1521, username: '<DATABASE_USER>', password: '<DATABASE_PASSWORD>', database: '<SERVICE_NAME>' } },
  { id: 'bigquery', name: 'Google BigQuery', category: 'Warehouse', directions: ['SOURCE', 'DESTINATION'], note: 'The service account must have only the required project and dataset roles. credentials_json is a JSON-encoded string in connector versions that define it as a string.', source: { project_id: '<GCP_PROJECT_ID>', dataset_id: '<BIGQUERY_DATASET>', credentials_json: '<SERVICE_ACCOUNT_JSON_STRING>' }, destination: { project_id: '<GCP_PROJECT_ID>', dataset_id: '<BIGQUERY_DATASET>', dataset_location: '<DATASET_LOCATION>', credentials_json: '<SERVICE_ACCOUNT_JSON_STRING>' } },
  { id: 'redshift', name: 'Amazon Redshift', category: 'Warehouse', directions: ['SOURCE', 'DESTINATION'], note: 'Restrict the IAM/database role to the target cluster and schemas.', source: { host: '<REDSHIFT_ENDPOINT>', port: 5439, database: '<DATABASE>', username: '<USERNAME>', password: '<PASSWORD>', schema: 'public' }, destination: { host: '<REDSHIFT_ENDPOINT>', port: 5439, database: '<DATABASE>', username: '<USERNAME>', password: '<PASSWORD>', schema: 'public' } },
  { id: 'databricks', name: 'Databricks', category: 'Warehouse', directions: ['SOURCE', 'DESTINATION'], note: 'Use a scoped access token or supported service principal authentication.', source: { host: '<DATABRICKS_HOST>', http_path: '<SQL_WAREHOUSE_HTTP_PATH>', catalog: '<CATALOG>', schema: '<SCHEMA>', access_token: '<ACCESS_TOKEN>' }, destination: { host: '<DATABRICKS_HOST>', http_path: '<SQL_WAREHOUSE_HTTP_PATH>', catalog: '<CATALOG>', schema: '<SCHEMA>', access_token: '<ACCESS_TOKEN>' } },
  { id: 'gcs', name: 'Google Cloud Storage', category: 'Cloud storage', directions: ['SOURCE', 'DESTINATION'], note: 'Use a dedicated service account with access only to the required bucket.', source: { gcs_bucket: '<BUCKET_NAME>', service_account_json: '<SERVICE_ACCOUNT_JSON_STRING>' }, destination: { gcs_bucket: '<BUCKET_NAME>', service_account_json: '<SERVICE_ACCOUNT_JSON_STRING>' } }
];

export function getConnectorTemplate(id: string, direction: ConnectorDirection) {
  const item = connectorTemplates.find(connector => connector.id === id && connector.directions.includes(direction));
  if (!item) return null;
  return direction === 'SOURCE' ? item.source ?? null : item.destination ?? null;
}
