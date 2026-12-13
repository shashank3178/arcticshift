import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { DataServiceApiError, engineFor } from '@/lib/data-service/client';
import { parseProviderCounter } from '@/lib/observability/airbyte';
import { persistProviderExecutionDetails } from '@/lib/observability/provider-details';
import { NextResponse } from 'next/server';

const terminalStatuses = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'];
function statusOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const status = value.toLowerCase();
  if (status === 'running') return 'RUNNING';
  if (status === 'succeeded' || status === 'success') return 'SUCCEEDED';
  if (status === 'failed') return 'FAILED';
  if (status === 'cancelled' || status === 'canceled') return 'CANCELLED';
  if (status === 'incomplete') return 'INCOMPLETE';
  if (status === 'queued') return 'QUEUED';
  if (status === 'pending') return 'PENDING';
  return null;
}
function durationSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value !== 'string') return null;
  const iso = value.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!iso) return null;
  return Math.round(Number(iso[1] ?? 0) * 3600 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0));
}
function metricOf(value: unknown): bigint | null {
  return parseProviderCounter(value);
}
function dateOf(value: unknown): Date | null {
  if (!value) return null;
  const date = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function configuredStreams(configuration: unknown) {
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) return [];
  const values = (configuration as Record<string, unknown>).streams;
  if (!Array.isArray(values)) return [];
  return values.flatMap(value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const stream = value as Record<string, unknown>;
    const name = typeof stream.name === 'string' ? stream.name : '';
    if (!name) return [];
    return [{ name, namespace: typeof stream.namespace === 'string' ? stream.namespace : null, syncMode: typeof stream.syncMode === 'string' ? stream.syncMode : null }];
  });
}

async function readSamples(jobId: string) {
  const rows = await db.jobMetricSample.findMany({ where: { jobId }, orderBy: { sampledAt: 'desc' }, take: 120 });
  return rows.reverse().map(sample => ({
    at: sample.sampledAt.toISOString(),
    bytes: sample.bytesSynced?.toString() ?? null,
    rows: sample.rowsSynced?.toString() ?? null,
  }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const { id } = await params;
  const job = await db.jobRun.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { pipeline: { include: { source: { select: { installationId: true } } } } },
  });
  if (!job) return NextResponse.json({ error: { code: 'JOB_NOT_FOUND', message: 'Job not found.' } }, { status: 404 });

  const now = new Date();
  const capability = await db.providerCapability.findUnique({
    where: { installationId_capabilityKey: { installationId: job.pipeline.source.installationId, capabilityKey: 'job_detail_read' } },
    select: { status: true },
  });
  if (capability?.status === 'UNSUPPORTED') {
    const samples = await readSamples(job.id);
    return NextResponse.json({
      job: { id: job.id, status: job.status, externalJobId: job.externalJobId, startedAt: job.startedAt, finishedAt: job.finishedAt, duration: job.duration, errorSummary: job.errorSummary, pipeline: { id: job.pipeline.id, name: job.pipeline.name } },
      metrics: { bytesSynced: job.bytesSynced?.toString() ?? null, rowsSynced: job.rowsSynced?.toString() ?? null, durationSeconds: job.duration, startedAt: job.startedAt?.toISOString() ?? null },
      origin: 'local_snapshot', samples, streams: configuredStreams(job.pipeline.configuration),
      warning: 'This Airbyte installation does not expose a supported job-detail endpoint. Webhook events and persisted snapshots remain available.',
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  }
  try {
    const installationId = job.pipeline.source.installationId;
    const client = await engineFor(auth.org.id, installationId);
    const remote = await client.request<Record<string, unknown>>(`jobs/${encodeURIComponent(job.externalJobId)}`);
    const status = statusOf(remote.status) ?? job.status;
    const startedAt = dateOf(remote.startTime ?? remote.startedAt) ?? job.startedAt;
    const terminal = terminalStatuses.includes(status);
    const finishedAt = terminal ? dateOf(remote.finishTime ?? remote.finishedAt ?? remote.lastUpdatedAt) ?? job.finishedAt ?? now : null;
    const duration = durationSeconds(remote.duration)
      ?? (terminal && startedAt && finishedAt ? Math.max(0, Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000)) : job.duration);
    const bytesSynced = metricOf(remote.bytesSynced);
    const rowsSynced = metricOf(remote.rowsSynced);
    const persistedBytes = bytesSynced == null ? job.bytesSynced : bytesSynced;
    const persistedRows = rowsSynced == null ? job.rowsSynced : rowsSynced;

    const updated = await db.jobRun.update({
      where: { id: job.id },
      data: {
        status: status as never,
        startedAt,
        finishedAt,
        duration,
        bytesSynced: persistedBytes,
        rowsSynced: persistedRows,
        errorSummary: status === 'FAILED' || status === 'INCOMPLETE'
          ? String(remote.failureReason ?? remote.message ?? 'The provider reported an unsuccessful sync.').slice(0, 1000)
          : job.errorSummary,
      },
    });

    const latestSample = await db.jobMetricSample.findFirst({ where: { jobId: job.id }, orderBy: { sampledAt: 'desc' } });
    if ((persistedBytes != null || persistedRows != null) && (!latestSample || now.getTime() - latestSample.sampledAt.getTime() >= 5_000)) {
      await db.$transaction(async tx => {
        await tx.jobMetricSample.create({
          data: { jobId: job.id, sampledAt: now, bytesSynced: persistedBytes, rowsSynced: persistedRows },
        });
        if (persistedBytes != null && persistedBytes.toString().length <= 32) {
          await tx.metricObservation.create({ data: {
            organizationId: auth.org.id, jobId: job.id, metricKey: 'bytes_synced',
            numericValue: persistedBytes.toString(), unit: 'bytes', sourceKind: 'PROVIDER_API',
            quality: 'OBSERVED', observedAt: now,
          } });
        }
        if (persistedRows != null && persistedRows.toString().length <= 32) {
          await tx.metricObservation.create({ data: {
            organizationId: auth.org.id, jobId: job.id, metricKey: 'rows_synced',
            numericValue: persistedRows.toString(), unit: 'records', sourceKind: 'PROVIDER_API',
            quality: 'OBSERVED', observedAt: now,
          } });
        }
      });
    }

    const executionDetails = await db.$transaction(tx => persistProviderExecutionDetails(tx, job, remote, now));
    if (executionDetails.attempts > 0) {
      await db.providerCapability.upsert({
        where: { installationId_capabilityKey: { installationId, capabilityKey: 'job_attempts' } },
        create: { installationId, capabilityKey: 'job_attempts', status: 'AVAILABLE', checkedAt: now, details: { verifiedBy: 'provider job detail response' } },
        update: { status: 'AVAILABLE', checkedAt: now, details: { verifiedBy: 'provider job detail response' } },
      });
    }
    if (executionDetails.streamMetrics > 0) {
      await db.providerCapability.upsert({
        where: { installationId_capabilityKey: { installationId, capabilityKey: 'stream_metrics' } },
        create: { installationId, capabilityKey: 'stream_metrics', status: 'AVAILABLE', checkedAt: now, details: { verifiedBy: 'provider attempt streamStats response' } },
        update: { status: 'AVAILABLE', checkedAt: now, details: { verifiedBy: 'provider attempt streamStats response' } },
      });
    }

    await db.providerCapability.upsert({
      where: { installationId_capabilityKey: { installationId, capabilityKey: 'job_detail_read' } },
      create: { installationId, capabilityKey: 'job_detail_read', status: 'AVAILABLE', checkedAt: now, details: { verifiedBy: 'successful job detail read' } },
      update: { status: 'AVAILABLE', checkedAt: now, details: { verifiedBy: 'successful job detail read' } },
    });

    if (terminal) {
      await db.pipeline.update({ where: { id: job.pipelineId }, data: { status: status === 'SUCCEEDED' ? 'ACTIVE' : 'FAILED' } });
    }
    const samples = await readSamples(job.id);
    return NextResponse.json({
      job: { ...updated, bytesSynced: updated.bytesSynced?.toString() ?? null, rowsSynced: updated.rowsSynced?.toString() ?? null, pipeline: { id: job.pipeline.id, name: job.pipeline.name } },
      metrics: { bytesSynced: persistedBytes?.toString() ?? null, rowsSynced: persistedRows?.toString() ?? null, durationSeconds: duration, startedAt: startedAt?.toISOString() ?? null },
      origin: 'provider_api', executionDetails, samples, streams: configuredStreams(job.pipeline.configuration), sampledAt: samples[samples.length - 1]?.at ?? null,
      metricQuality: {
        bytesSynced: bytesSynced != null ? 'OBSERVED' : persistedBytes != null ? 'STALE' : 'NOT_REPORTED',
        rowsSynced: rowsSynced != null ? 'OBSERVED' : persistedRows != null ? 'STALE' : 'NOT_REPORTED',
      },
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    if (error instanceof DataServiceApiError && [405, 501].includes(error.status)) {
      await db.providerCapability.upsert({
        where: { installationId_capabilityKey: { installationId: job.pipeline.source.installationId, capabilityKey: 'job_detail_read' } },
        create: { installationId: job.pipeline.source.installationId, capabilityKey: 'job_detail_read', status: 'UNSUPPORTED', checkedAt: now, details: { httpStatus: error.status } },
        update: { status: 'UNSUPPORTED', checkedAt: now, details: { httpStatus: error.status } },
      });
    }
    const samples = await readSamples(job.id);
    return NextResponse.json({
      job: { id: job.id, status: job.status, externalJobId: job.externalJobId, startedAt: job.startedAt, finishedAt: job.finishedAt, duration: job.duration, errorSummary: job.errorSummary, pipeline: { id: job.pipeline.id, name: job.pipeline.name } },
      metrics: { bytesSynced: job.bytesSynced?.toString() ?? null, rowsSynced: job.rowsSynced?.toString() ?? null, durationSeconds: job.duration, startedAt: job.startedAt?.toISOString() ?? null },
      origin: 'local_snapshot', samples, streams: configuredStreams(job.pipeline.configuration),
      warning: error instanceof Error ? error.message : 'Live job status unavailable.',
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  }
}
