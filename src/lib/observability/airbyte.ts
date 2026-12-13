export type AirbyteNotification = {
  status: 'SUCCEEDED' | 'FAILED' | null;
  connectionId: string | null;
  jobId: string | null;
  bytesCommitted: string | null;
  recordsCommitted: string | null;
  bytesEmitted: string | null;
  recordsEmitted: string | null;
  durationSeconds: number | null;
  errorMessage: string | null;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function firstValue(...values: unknown[]): unknown {
  return values.find(value => value !== undefined && value !== null && value !== '');
}

function nonNegativeInteger(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') return null;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  try {
    return BigInt(text).toString();
  } catch {
    return null;
  }
}

function finiteDuration(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
}

/**
 * Airbyte Cloud/Core notification payloads document a nested data object with
 * connection, success, committed/emitted counters, duration and errorMessage.
 * Job IDs are optional because the documented notification contract does not
 * guarantee one. Unknown payloads intentionally remain unclassified.
 */
export function normalizeAirbyteNotification(
  payloadValue: unknown,
  eventTypeValue?: string | null,
): AirbyteNotification {
  const payload = record(payloadValue);
  const data = record(payload.data ?? payload);
  const connection = record(data.connection);
  const eventType = String(eventTypeValue ?? payload.eventType ?? payload.type ?? payload.event ?? '').toLowerCase();
  const success = firstValue(data.success, payload.success);
  let status: AirbyteNotification['status'] = null;

  if (typeof success === 'boolean') status = success ? 'SUCCEEDED' : 'FAILED';
  else if (/(success|succeeded|sync_succeeded)/.test(eventType)) status = 'SUCCEEDED';
  else if (/(fail|failed|sync_failed)/.test(eventType)) status = 'FAILED';

  const connectionId = firstValue(
    connection.id, data.connectionId, data.connection_id,
    record(payload.connection).id, payload.connectionId, payload.connection_id,
  );
  const jobId = firstValue(data.jobId, data.job_id, payload.jobId, payload.job_id);
  const committedBytes = firstValue(data.bytesCommitted, data.bytes_committed, payload.bytesCommitted);
  const committedRecords = firstValue(data.recordsCommitted, data.records_committed, payload.recordsCommitted);
  const emittedBytes = firstValue(data.bytesEmitted, data.bytes_emitted, payload.bytesEmitted);
  const emittedRecords = firstValue(data.recordsEmitted, data.records_emitted, payload.recordsEmitted);

  return {
    status,
    connectionId: connectionId == null ? null : String(connectionId).slice(0, 200),
    jobId: jobId == null ? null : String(jobId).slice(0, 200),
    bytesCommitted: nonNegativeInteger(committedBytes),
    recordsCommitted: nonNegativeInteger(committedRecords),
    bytesEmitted: nonNegativeInteger(emittedBytes),
    recordsEmitted: nonNegativeInteger(emittedRecords),
    durationSeconds: finiteDuration(firstValue(data.durationInSeconds, data.duration_seconds, payload.durationInSeconds)),
    errorMessage: typeof firstValue(data.errorMessage, data.error_message, payload.errorMessage) === 'string'
      ? String(firstValue(data.errorMessage, data.error_message, payload.errorMessage)).slice(0, 1000)
      : null,
  };
}

export function parseProviderJobStatus(value: unknown): 'PENDING' | 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'INCOMPLETE' | null {
  if (typeof value !== 'string') return null;
  switch (value.toLowerCase()) {
    case 'pending': return 'PENDING';
    case 'queued': return 'QUEUED';
    case 'running': return 'RUNNING';
    case 'succeeded':
    case 'success': return 'SUCCEEDED';
    case 'failed': return 'FAILED';
    case 'cancelled':
    case 'canceled': return 'CANCELLED';
    case 'incomplete': return 'INCOMPLETE';
    default: return null;
  }
}

export function parseProviderDate(value: unknown): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = typeof value === 'number'
    ? new Date(value < 1e12 ? value * 1000 : value)
    : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseProviderCounter(value: unknown): bigint | null {
  const normalized = nonNegativeInteger(value);
  return normalized == null ? null : BigInt(normalized);
}
