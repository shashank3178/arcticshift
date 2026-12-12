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

  it('does not regress a terminal attempt when a stale response reports it running', async () => {\n    const tx = {\n      jobAttempt: { findUnique: vi.fn().mockResolvedValue({ status: 'SUCCEEDED' }), upsert: vi.fn().mockResolvedValue({}) },\n      streamMetricObservation: { findFirst: vi.fn(), create: vi.fn() },\n    };\n    await persistProviderExecutionDetails(tx as never, { id: 'job-3', organizationId: 'org-1' }, { attempts: [{ attemptNumber: 1, status: 'running' }] }, new Date());\n    expect(tx.jobAttempt.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ status: 'SUCCEEDED' }) }));\n  });\n\n  it('does not synthesize attempt or stream records when the provider omits them', async () => {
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
});
