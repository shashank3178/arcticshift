import { describe, expect, it } from 'vitest';
import {
  normalizeAirbyteNotification,
  parseProviderCounter,
  parseProviderDate,
  parseProviderJobStatus,
} from './airbyte';

describe('Airbyte notification normalization', () => {
  it('reads documented successful sync payload fields and committed counters', () => {
    const result = normalizeAirbyteNotification({
      data: {
        connection: { id: 'connection-1' },
        success: true,
        bytesCommitted: 90,
        recordsCommitted: 45,
        bytesEmitted: 120,
        recordsEmitted: 60,
        durationInSeconds: 32,
      },
    });
    expect(result).toMatchObject({
      status: 'SUCCEEDED',
      connectionId: 'connection-1',
      bytesCommitted: '90',
      recordsCommitted: '45',
      bytesEmitted: '120',
      recordsEmitted: '60',
      durationSeconds: 32,
    });
  });

  it('normalizes failed notifications and bounds the error message', () => {
    const result = normalizeAirbyteNotification({
      data: { success: false, errorMessage: 'Invalid credentials', connection: { id: 'c-2' } },
    });
    expect(result.status).toBe('FAILED');
    expect(result.errorMessage).toBe('Invalid credentials');
  });

  it('does not invent job IDs or status for incomplete payloads', () => {
    const result = normalizeAirbyteNotification({ data: { connection: { id: 'c-3' } } });
    expect(result.status).toBeNull();
    expect(result.jobId).toBeNull();
    expect(result.recordsCommitted).toBeNull();
  });

  it('rejects negative, fractional and malformed counters without coercing to zero', () => {
    expect(parseProviderCounter(-1)).toBeNull();
    expect(parseProviderCounter(1.5)).toBeNull();
    expect(parseProviderCounter('NaN')).toBeNull();
    expect(parseProviderCounter(9_007_199_254_740_993)).toBeNull();
    expect(parseProviderCounter('9007199254740993')?.toString()).toBe('9007199254740993');
  });
});

describe('provider job response parsing', () => {
  it('maps all documented job lifecycle states', () => {
    expect(parseProviderJobStatus('pending')).toBe('PENDING');
    expect(parseProviderJobStatus('queued')).toBe('QUEUED');
    expect(parseProviderJobStatus('running')).toBe('RUNNING');
    expect(parseProviderJobStatus('succeeded')).toBe('SUCCEEDED');
    expect(parseProviderJobStatus('failed')).toBe('FAILED');
    expect(parseProviderJobStatus('cancelled')).toBe('CANCELLED');
    expect(parseProviderJobStatus('incomplete')).toBe('INCOMPLETE');
    expect(parseProviderJobStatus('unknown')).toBeNull();
  });

  it('parses seconds, milliseconds and ISO timestamps safely', () => {
    expect(parseProviderDate(1_700_000_000)?.toISOString()).toBe('2023-11-14T22:13:20.000Z');
    expect(parseProviderDate('2024-01-01T00:00:00Z')?.toISOString()).toBe('2024-01-01T00:00:00.000Z');
    expect(parseProviderDate('not-a-date')).toBeNull();
  });
});
