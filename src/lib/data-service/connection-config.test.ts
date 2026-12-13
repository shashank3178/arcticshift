import { describe, expect, it } from 'vitest';
import { buildConfiguredStreams } from './connection-config';

describe('public v1 connection stream payloads', () => {
  it('uses the combined sync mode enum expected by the public API', () => {
    expect(buildConfiguredStreams([{ name: 'orders', namespace: 'public', syncMode: 'full_refresh_append' }])).toEqual([{
      name: 'orders',
      namespace: 'public',
      syncMode: 'full_refresh_append',
    }]);
  });

  it('requires a cursor for incremental syncs without a source-defined cursor', () => {
    expect(() => buildConfiguredStreams([{ name: 'orders', syncMode: 'incremental_append' }])).toThrow(/cursor field/);
  });

  it('supports source-defined cursor fields', () => {
    expect(buildConfiguredStreams([{
      name: 'orders',
      syncMode: 'incremental_append',
      sourceDefinedCursorField: true,
    }])).toEqual([{
      name: 'orders',
      syncMode: 'incremental_append',
      sourceDefinedCursorField: true,
    }]);
  });

  it('requires a primary key for incremental deduplication with a user-defined cursor', () => {
    expect(() => buildConfiguredStreams([{
      name: 'orders',
      syncMode: 'incremental_deduped_history',
      cursorField: ['updated_at'],
    }])).toThrow(/primary key/);
  });

  it('preserves cursor and composite primary-key fields', () => {
    expect(buildConfiguredStreams([{
      name: 'orders',
      syncMode: 'incremental_deduped_history',
      cursorField: ['updated_at'],
      primaryKey: [['tenant_id'], ['order_id']],
    }])[0]).toEqual({
      name: 'orders',
      syncMode: 'incremental_deduped_history',
      cursorField: ['updated_at'],
      primaryKey: [['tenant_id'], ['order_id']],
    });
  });

  it('does not send a primary key when the source defines its own cursor', () => {
    expect(buildConfiguredStreams([{
      name: 'orders',
      syncMode: 'incremental_deduped_history',
      sourceDefinedCursorField: true,
      primaryKey: [['id']],
    }])[0]).toEqual({
      name: 'orders',
      syncMode: 'incremental_deduped_history',
      sourceDefinedCursorField: true,
    });
  });
});
