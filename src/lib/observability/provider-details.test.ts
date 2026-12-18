import { describe, expect, it, vi } from 'vitest';
import { persistProviderExecutionDetails } from './provider-details';

describe('provider execution detail normalization', () => {
  it('persists only provider-reported attempts and stream counters', async () => {
    const tx = {
      jobAttempt: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn().mockResolvedValue({}) },
      streamMetricObservation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const result = await persistProviderExecutionDetails(
      tx as never,
      { id: 'job-1', organizationId: 'org-1' },
      {
        job: {
          attempts: [{
            attemptNumber: 2,
            id: 'attempt-2',
            status: 'succeeded',
            startedAt: '2026-12-12T10:00:00Z',
            finishedAt: '2026-12-12T10:01:00Z',
            bytesCommitted: '9007199254740993',
            recordsCommitted: '42',
            streamStats: [{
              stream: { name: 'orders', namespace: 'public' },
              stats: { bytesCommitted: '9007199254740993', recordsCommitted: '42', bytesEmitted: '50' },
            }],
          }],
        },
      },
      new Date('2026-12-12T10:01:01Z'),
    );

    expect(result).toEqual({ attempts: 1, streamMetrics: 3 });
    expect(tx.jobAttempt.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { jobId_attemptNumber: { jobId: 'job-1', attemptNumber: 2 } },
      create: expect.objectContaining({
        status: 'SUCCEEDED',
        bytesSynced: 9007199254740993n,
        rowsSynced: 42n,
        sourceKind: 'PROVIDER_API',
      }),
    }));
    expect(tx.streamMetricObservation.create).toHaveBeenCalledTimes(3);
    expect(tx.streamMetricObservation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        streamName: 'orders',
        namespace: 'public',
        metricKey: 'bytes_committed',
        numericValue: '9007199254740993',
        quality: 'OBSERVED',
      }),
    }));
  });

  it('does not regress a terminal attempt when a stale response reports it running', async () => {
    const tx = {
      jobAttempt: { findUnique: vi.fn().mockResolvedValue({ status: 'SUCCEEDED' }), upsert: vi.fn().mockResolvedValue({}) },
      streamMetricObservation: { findFirst: vi.fn(), create: vi.fn() },
    };
    await persistProviderExecutionDetails(tx as never, { id: 'job-3', organizationId: 'org-1' }, { attempts: [{ attemptNumber: 1, status: 'running' }] }, new Date());
    expect(tx.jobAttempt.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ status: 'SUCCEEDED' }) }));
  });

  it('does not synthesize attempt or stream records when the provider omits them', async () => {
    const tx = {
      jobAttempt: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn() },
      streamMetricObservation: { findFirst: vi.fn(), create: vi.fn() },
    };
    const result = await persistProviderExecutionDetails(
      tx as never,
      { id: 'job-2', organizationId: 'org-1' },
      { status: 'succeeded', bytesSynced: '100', rowsSynced: '10' },
      new Date(),
    );
    expect(result).toEqual({ attempts: 0, streamMetrics: 0 });
    expect(tx.jobAttempt.upsert).not.toHaveBeenCalled();
    expect(tx.streamMetricObservation.create).not.toHaveBeenCalled();
  });

  it('persists Airbyte STREAM estimate trace messages with provider timestamps', async () => {
    const tx = {
      jobAttempt: { findUnique: vi.fn(), upsert: vi.fn() },
      streamMetricObservation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const result = await persistProviderExecutionDetails(
      tx as never,
      { id: 'job-estimate', organizationId: 'org-1' },
      { messages: [{ type: 'TRACE', trace: { type: 'ESTIMATE', emitted_at: 1797079200000, estimate: { type: 'STREAM', name: 'orders', namespace: 'public', row_estimate: 1250, byte_estimate: 8192 } } }] },
      new Date('2026-12-12T10:01:01Z'),
    );
    expect(result).toEqual({ attempts: 0, streamMetrics: 2 });
    expect(tx.streamMetricObservation.create).toHaveBeenCalledTimes(2);
    expect(tx.streamMetricObservation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        streamName: 'orders', namespace: 'public', metricKey: 'estimated_rows',
        numericValue: '1250', sourceKind: 'AIRBYTE_TRACE', quality: 'ESTIMATE',
        observedAt: new Date(1797079200000),
      }),
    }));
  });
});
