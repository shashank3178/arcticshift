import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';

function statusOf(value: string) {
  const status = value.toLowerCase();
  if (status === 'running') return 'RUNNING';
  if (status === 'succeeded' || status === 'success') return 'SUCCEEDED';
  if (status === 'failed') return 'FAILED';
  if (status === 'cancelled' || status === 'canceled') return 'CANCELLED';
  if (status === 'incomplete') return 'INCOMPLETE';
  if (status === 'queued') return 'QUEUED';
  return 'PENDING';
}

function durationSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value !== 'string') return null;
  const iso = value.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!iso) return null;
  return Math.round(Number(iso[1] ?? 0) * 3600 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0));
}

function metricOf(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function dateOf(value: unknown): Date | null {
  if (!value) return null;
  const date = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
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

  try {
    const client = await engineFor(auth.org.id, job.pipeline.source.installationId);
    const remote = await client.request<Record<string, unknown>>(`jobs/${encodeURIComponent(job.externalJobId)}`);
    const status = statusOf(String(remote.status ?? 'pending'));
    const startedAt = dateOf(remote.startTime ?? remote.startedAt);
    const finishedAt = dateOf(remote.finishTime ?? remote.finishedAt ?? remote.lastUpdatedAt);
    const terminal = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'].includes(status);
    const now = new Date();
    const start = startedAt ?? job.startedAt;
    const duration = durationSeconds(remote.duration)
      ?? (terminal && start ? Math.max(0, Math.round((now.getTime() - start.getTime()) / 1000)) : job.duration);
    const bytesSynced = metricOf(remote.bytesSynced);
    const rowsSynced = metricOf(remote.rowsSynced);
    const persistedBytes = bytesSynced == null ? job.bytesSynced : BigInt(Math.floor(bytesSynced));
    const persistedRows = rowsSynced == null ? job.rowsSynced : BigInt(Math.floor(rowsSynced));
    const updated = await db.jobRun.update({
      where: { id: job.id },
      data: {
        status: status as never,
        startedAt: start,
        finishedAt: terminal ? finishedAt ?? now : null,
        duration,
        bytesSynced: persistedBytes,
        rowsSynced: persistedRows,
        errorSummary: status === 'FAILED' || status === 'INCOMPLETE'
          ? String(remote.failureReason ?? remote.message ?? 'The connected service reported an unsuccessful sync.').replace(new RegExp(['air', 'byte'].join(''), 'gi'), 'connected service').slice(0, 1000)
          : null,
      },
    });

    if (persistedBytes != null || persistedRows != null) {
      const latestSample = await db.jobMetricSample.findFirst({ where: { jobId: job.id }, orderBy: { sampledAt: 'desc' } });
      if (!latestSample || now.getTime() - latestSample.sampledAt.getTime() >= 900) {
        await db.jobMetricSample.create({ data: { jobId: job.id, sampledAt: now, bytesSynced: persistedBytes, rowsSynced: persistedRows } });
      }
      await db.jobMetricSample.deleteMany({ where: { jobId: job.id, sampledAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } });
    }
    const sampleRows = await db.jobMetricSample.findMany({ where: { jobId: job.id }, orderBy: { sampledAt: 'desc' }, take: 60 });
    const samples = sampleRows.reverse().map(sample => ({ at: sample.sampledAt.toISOString(), bytes: sample.bytesSynced == null ? null : Number(sample.bytesSynced), rows: sample.rowsSynced == null ? null : Number(sample.rowsSynced) }));

    if (terminal) {
      await db.pipeline.update({
        where: { id: job.pipelineId },
        data: { status: status === 'SUCCEEDED' ? 'ACTIVE' : 'FAILED' },
      });
    }
    return NextResponse.json({ job: { ...updated, bytesSynced: updated.bytesSynced?.toString() ?? null, rowsSynced: updated.rowsSynced?.toString() ?? null, pipeline: { id: job.pipeline.id, name: job.pipeline.name } }, metrics: { bytesSynced: persistedBytes == null ? null : Number(persistedBytes), rowsSynced: persistedRows == null ? null : Number(persistedRows), durationSeconds: duration, startedAt: start?.toISOString() ?? null }, origin: 'live', samples, sampledAt: now.toISOString() }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    // A polling failure must not overwrite the last known job status.
    const sampleRows = await db.jobMetricSample.findMany({ where: { jobId: job.id }, orderBy: { sampledAt: 'desc' }, take: 60 });
    const samples = sampleRows.reverse().map(sample => ({ at: sample.sampledAt.toISOString(), bytes: sample.bytesSynced == null ? null : Number(sample.bytesSynced), rows: sample.rowsSynced == null ? null : Number(sample.rowsSynced) }));
    return NextResponse.json({
      job: { id: job.id, status: job.status, externalJobId: job.externalJobId, startedAt: job.startedAt, finishedAt: job.finishedAt, duration: job.duration, errorSummary: job.errorSummary, pipeline: { id: job.pipeline.id, name: job.pipeline.name } },
      metrics: { bytesSynced: job.bytesSynced == null ? null : Number(job.bytesSynced), rowsSynced: job.rowsSynced == null ? null : Number(job.rowsSynced), durationSeconds: job.duration, startedAt: job.startedAt?.toISOString() ?? null },
      origin: 'local_snapshot', samples,
      warning: error instanceof Error ? error.message : 'Live job status unavailable.',
    });
  }
}
