import { describe, expect, it } from 'vitest';
import { connectorTemplates, getConnectorTemplate } from './catalog';

describe('curated connector templates', () => {
  it('contains only the supported initial connector set', () => {
    expect(connectorTemplates.map(item => item.id)).toEqual([
      'postgres', 'mysql', 'mssql', 'oracle', 'mongodb', 'bigquery',
      'snowflake', 'redshift', 'databricks', 's3', 'azure_blob_storage', 'gcs',
    ]);
  });

  it('provides direction-specific examples for each listed connector', () => {
    for (const connector of connectorTemplates) {
      if (connector.directions.includes('SOURCE')) expect(getConnectorTemplate(connector.id, 'SOURCE')).toBeTruthy();
      if (connector.directions.includes('DESTINATION')) expect(getConnectorTemplate(connector.id, 'DESTINATION')).toBeTruthy();
    }
  });

  it('does not silently return a template for an unsupported connector/direction', () => {
    expect(getConnectorTemplate('not-supported', 'SOURCE')).toBeNull();
  });

  it('keeps credentials as placeholders rather than real secrets', () => {
    for (const connector of connectorTemplates) {
      for (const direction of connector.directions) {
        const value = getConnectorTemplate(connector.id, direction);
        expect(JSON.stringify(value)).not.toMatch(/(sk-[A-Za-z0-9]{20,}|-----BEGIN PRIVATE KEY-----)/);
      }
    }
  });
});
