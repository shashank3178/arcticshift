import { timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { DataServiceApiError, engineFor } from '@/lib/data-service/client';
import {
  normalizeAirbyteNotification,
  parseProviderCounter,
  parseProviderDate,
  parseProviderJobStatus,
} from '@/lib/observability/airbyte';
import { persistProviderExecutionDetails } from '@/lib/observability/provider-details';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const activeStatuses = ['PENDING', 'QUEUED', 'RUNNING'] as const;
const terminalStatuses = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'];

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    ?? request.headers.get('x-cron-secret') ?? '';
  const left = Buffer.from(secret);
  const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function persistMetric(
  tx: Prisma.TransactionClient,
  job: { id: string; organizationId: string },
  metricKey: string,
  value: bigint | null,
  unit: string,
  sourceKind: 'AIRBYTE_WEBHOOK' | 'PROVIDER_API',
  observedAt: Date,
  dimensions?: Record<string, unknown>,
) {
  if (value == null || value.toString().length > 32) return;
  const latest = await tx.metricObservation.findFirst({
    where: { jobId: job.id, metricKey },
    orderBy: { observedAt: 'desc' },
    select: { numericValue: true, observedAt: true },
  });
  if (latest?.numericValue?.toString() === value.toString() &&
      observedAt.getTime() - latest.observedAt.getTime() < 60_000) return;
  await tx.metricObservation.create({
    data: {
      organizationId: job.organizationId,
      jobId: job.id,
      metricKey,
      numericValue: value.toString(),
      unit,
      sourceKind,
      quality: 'OBSERVED',
      observedAt,
      dimensions: dimensions ? dimensions as Prisma.InputJsonObject : undefined,
    },
  });
}

async function processEvents() {
  const events = await db.providerEvent.findMany({
    where: { processedAt: null },
    orderBy: { receivedAt: 'asc' },
    take: 100,
  });
  let processed = 0;
  let deferred = 0;

  for (const event of events) {
    const claim = await db.providerEvent.updateMany({
      where: { id: event.id, processedAt: null, OR: [{ processingStartedAt: null }, { processingStartedAt: { lt: new Date(Date.now() - 5 * 60_000) } }] },
      data: { processingStartedAt: new Date(), processingAttempts: { increment: 1 }, processingError: null },
    });
    if (!claim.count) continue;

    if (event.processingAttempts >= 10) {
      await db.providerEvent.update({
        where: { id: event.id },
        data: {
          processedAt: new Date(),
          processingStartedAt: null,
          processingError: 'Moved out of automatic retry after 10 unsuccessful processing attempts; inspect the retained event payload.',
        },
      });
      continue;
    }

    try {
      const normalized = normalizeAirbyteNotification(event.payload, event.eventType);
      if (!normalized.status) {
        await db.providerEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), processingStartedAt: null, processingError: 'Ignored: event is not a documented success/failure sync notification.' },
        });
        processed += 1;
        continue;
      }

      if (!normalized.jobId && !normalized.connectionId) {
        await db.providerEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), processingStartedAt: null, processingError: 'Ignored: notification contains no connection or job identifier for safe correlation.' },
        });
        processed += 1;
        continue;
      }

      const pipelineWhere = {
        is: {
          source: { is: { installationId: event.installationId } },
          ...(normalized.connectionId ? { externalConnectionId: normalized.connectionId } : {}),
        },
      };
      const job = await db.jobRun.findFirst({
        where: {
          ...(normalized.jobId ? { externalJobId: normalized.jobId } : {}),
          pipeline: pipelineWhere,
          ...(normalized.jobId ? {} : { status: { in: [...activeStatuses] } }),
        },
        include: { pipeline: true },
        orderBy: { createdAt: 'desc' },
      });

      if (!job) {
        await db.providerEvent.update({
          where: { id: event.id },
          data: { processingStartedAt: null, processingError: 'No matching local job yet; will retry on the next worker run.' },
        });
        deferred += 1;
        continue;
      }

      const occurredAt = event.occurredAt ?? event.receivedAt;
      if (occurredAt.getTime() < job.createdAt.getTime() - 60_000) {
        await db.providerEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), processingStartedAt: null, processingError: 'Ignored: notification predates the matched local job.' },
        });
        processed += 1;
        continue;
      }

      if (terminalStatuses.includes(job.status) && job.finishedAt && occurredAt.getTime() < job.finishedAt.getTime()) {
        await db.providerEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), processingStartedAt: null, processingError: 'Ignored: out-of-order notification predates the persisted terminal job state.' },
        });
        processed += 1;
        continue;
      }

      const bytes = parseProviderCounter(normalized.bytesCommitted);
      const rows = parseProviderCounter(normalized.recordsCommitted);
      const currentIsTerminal = terminalStatuses.includes(job.status);
      const safeStatus = currentIsTerminal && job.status !== normalized.status ? job.status : normalized.status;
      const finishedAt = job.finishedAt ?? occurredAt;
      const duration = normalized.durationSeconds ?? job.duration;

      const executionDetails = await db.$transaction(async tx => {
        await tx.jobRun.update({
          where: { id: job.id },
          data: {
            status: safeStatus,
            ...(job.startedAt ? { startedAt: job.startedAt } : {}),
            finishedAt: currentIsTerminal ? job.finishedAt : finishedAt,
            duration,
            ...(bytes != null ? { bytesSynced: bytes } : {}),
            ...(rows != null ? { rowsSynced: rows } : {}),
            ...(safeStatus === 'FAILED' ? { errorSummary: normalized.errorMessage ?? job.errorSummary ?? 'Airbyte reported a failed sync.' } : {}),
          },
        });
        await persistMetric(tx, job, 'bytes_synced', bytes, 'bytes', 'AIRBYTE_WEBHOOK', occurredAt, { metricRole: 'committed', eventType: event.eventType });
        await persistMetric(tx, job, 'rows_synced', rows, 'records', 'AIRBYTE_WEBHOOK', occurredAt, { metricRole: 'committed', eventType: event.eventType });
        await tx.providerEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), processingStartedAt: null, processingError: null },
        });
      });

      if (!currentIsTerminal) {
        await db.pipeline.update({
          where: { id: job.pipelineId },
          data: { status: safeStatus === 'SUCCEEDED' ? 'ACTIVE' : 'FAILED' },
        });
      }
      processed += 1;
    } catch (error) {
      await db.providerEvent.update({
        where: { id: event.id },
        data: {
          processingStartedAt: null,
          processingError: (error instanceof Error ? error.message : 'Unknown event processing error').slice(0, 1000),
        },
      });
      deferred += 1;
    }
  }
  return { scanned: events.length, processed, deferred };
}

async function reconcileJobs() {
  const jobs = await db.jobRun.findMany({
    where: { status: { in: [...activeStatuses] } },
    include: { pipeline: { include: { source: { select: { installationId: true } } } } },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  let checked = 0;
  let updated = 0;
  let unsupported = 0;

  for (const job of jobs) {
    const installationId = job.pipeline.source.installationId;
    const capability = await db.providerCapability.findUnique({
      where: { installationId_capabilityKey: { installationId, capabilityKey: 'job_detail_read' } },
      select: { status: true },
    });
    if (capability?.status === 'UNSUPPORTED') { unsupported += 1; continue; }

    try {
      const client = await engineFor(job.organizationId, installationId);
      const remote = await client.request<Record<string, unknown>>(`jobs/${encodeURIComponent(job.externalJobId)}`);
      const status = parseProviderJobStatus(remote.status);
      const startedAt = parseProviderDate(remote.startTime ?? remote.startedAt) ?? job.startedAt;
      const finishedAt = parseProviderDate(remote.finishTime ?? remote.finishedAt ?? remote.lastUpdatedAt);
      const bytes = parseProviderCounter(remote.bytesSynced);
      const rows = parseProviderCounter(remote.rowsSynced);
      const isTerminal = status != null && terminalStatuses.includes(status);
      const observedAt = parseProviderDate(remote.lastUpdatedAt ?? remote.updatedAt) ?? new Date();

      const executionDetails = await db.$transaction(async tx => {
        await tx.jobRun.update({
          where: { id: job.id },
          data: {
            ...(status ? { status } : {}),
            ...(startedAt ? { startedAt } : {}),
            ...(isTerminal ? { finishedAt: finishedAt ?? job.finishedAt ?? observedAt } : {}),
            ...(bytes != null ? { bytesSynced: bytes } : {}),
            ...(rows != null ? { rowsSynced: rows } : {}),
            ...(typeof remote.failureReason === 'string' && (status === 'FAILED' || status === 'INCOMPLETE')
              ? { errorSummary: remote.failureReason.slice(0, 1000) } : {}),
          },
        });
        await persistMetric(tx, job, 'bytes_synced', bytes, 'bytes', 'PROVIDER_API', observedAt);
        await persistMetric(tx, job, 'rows_synced', rows, 'records', 'PROVIDER_API', observedAt);
        return persistProviderExecutionDetails(tx, job, remote, observedAt);
      });
      for (const [capabilityKey, detected] of [['job_attempts', executionDetails.attempts > 0], ['stream_metrics', executionDetails.streamMetrics > 0]] as const) {
        if (!detected) continue;
        await db.providerCapability.upsert({
          where: { installationId_capabilityKey: { installationId, capabilityKey } },
          create: { installationId, capabilityKey, status: 'AVAILABLE', checkedAt: new Date(), details: { verifiedBy: 'scheduled provider job reconciliation' } },
          update: { status: 'AVAILABLE', checkedAt: new Date(), details: { verifiedBy: 'scheduled provider job reconciliation' } },
        });
      }
      await db.providerCapability.upsert({
        where: { installationId_capabilityKey: { installationId, capabilityKey: 'job_detail_read' } },
        create: { installationId, capabilityKey: 'job_detail_read', status: 'AVAILABLE', checkedAt: new Date(), details: { verifiedBy: 'scheduled reconciliation' } },
        update: { status: 'AVAILABLE', checkedAt: new Date(), details: { verifiedBy: 'scheduled reconciliation' } },
      });
      if (isTerminal) {
        await db.pipeline.update({
          where: { id: job.pipelineId },
          data: { status: status === 'SUCCEEDED' ? 'ACTIVE' : 'FAILED' },
        });
      }
      checked += 1;
      if (status || bytes != null || rows != null) updated += 1;
    } catch (error) {
      if (error instanceof DataServiceApiError && [405, 501].includes(error.status)) {
        await db.providerCapability.upsert({
          where: { installationId_capabilityKey: { installationId, capabilityKey: 'job_detail_read' } },
          create: { installationId, capabilityKey: 'job_detail_read', status: 'UNSUPPORTED', checkedAt: new Date(), details: { httpStatus: error.status } },
          update: { status: 'UNSUPPORTED', checkedAt: new Date(), details: { httpStatus: error.status } },
        });
        unsupported += 1;
      }
    }
  }
  return { candidates: jobs.length, checked, updated, unsupported };
}

async function applyRetention() {
  const now = Date.now();
  const metricCutoff = new Date(now - 180 * 24 * 60 * 60_000);
  const sampleCutoff = new Date(now - 30 * 24 * 60 * 60_000);
  const eventCutoff = new Date(now - 30 * 24 * 60 * 60_000);

  const [metrics, samples, events, attempts, streams] = await db.$transaction([
    db.metricObservation.deleteMany({ where: { observedAt: { lt: metricCutoff } } }),
    db.jobMetricSample.deleteMany({ where: { sampledAt: { lt: sampleCutoff } } }),
    db.providerEvent.deleteMany({ where: { processedAt: { not: null }, receivedAt: { lt: eventCutoff } } }),
    db.jobAttempt.deleteMany({ where: { observedAt: { lt: metricCutoff } } }),
    db.streamMetricObservation.deleteMany({ where: { observedAt: { lt: metricCutoff } } }),
  ]);
  return { metricObservationsDeleted: metrics.count, jobSamplesDeleted: samples.count, processedEventsDeleted: events.count, jobAttemptsDeleted: attempts.count, streamMetricObservationsDeleted: streams.count };
}

async function runWorker(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized worker request.' }, { status: 401 });
  try {
    const events = await processEvents();
    const reconciliation = await reconcileJobs();
    const retention = await applyRetention();
    return NextResponse.json({ ok: true, events, reconciliation, retention, completedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: 'Observability worker failed.' }, { status: 500 });
  }
}

export async function GET(request: Request) { return runWorker(request); }
export async function POST(request: Request) { return runWorker(request); }
