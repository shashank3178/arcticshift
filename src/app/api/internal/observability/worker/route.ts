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
import { detectThroughputRegression } from '@/lib/alerts/throughput';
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


async function reconcileSyncSubmissions() {
  const staleBefore = new Date(Date.now() - 45_000);
  const submissions = await db.syncSubmission.findMany({
    where: {
      status: { in: ['SUBMITTING', 'UNKNOWN'] },
      createdAt: { lt: staleBefore },
      OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(Date.now() - 5 * 60_000) } }],
    },
    include: {
      pipeline: { include: { source: { select: { installationId: true } } } },
    },
    orderBy: { createdAt: 'asc' },
    take: 5,
  });
  let checked = 0;
  let recovered = 0;
  let unresolved = 0;

  for (const submission of submissions) {
    try {
      const client = await engineFor(submission.organizationId, submission.pipeline.source.installationId);
      let remoteJob: Record<string, unknown> | null = null;

      if (submission.externalJobId) {
        remoteJob = await client.request<Record<string, unknown>>(`jobs/${encodeURIComponent(submission.externalJobId)}`, { signal: AbortSignal.timeout(8_000) });
      } else {
        const response = await client.request<{ data?: unknown[]; jobs?: unknown[] }>(
          `jobs?connectionId=${encodeURIComponent(submission.pipeline.externalConnectionId)}&jobType=sync&limit=100&orderBy=createdAt%7CDESC`,
          { signal: AbortSignal.timeout(8_000) },
        );
        const listedJobs = Array.isArray(response.data) ? response.data : Array.isArray(response.jobs) ? response.jobs : [];
        const candidates = listedJobs.map(value => {
          if (!value || typeof value !== 'object') return null;
          const outer = value as Record<string, unknown>;
          const nested = outer.job && typeof outer.job === 'object' ? outer.job as Record<string, unknown> : outer;
          const id = nested.id ?? nested.jobId;
          const connectionId = nested.connectionId ?? outer.connectionId;
          const started = parseProviderDate(nested.startTime ?? nested.startedAt ?? nested.createdAt);
          if (id == null || connectionId == null || String(connectionId) !== submission.pipeline.externalConnectionId) return null;
          if (nested.jobType != null && String(nested.jobType).toLowerCase() !== 'sync') return null;
          if (!started || started.getTime() < submission.createdAt.getTime() - 120_000 || started.getTime() > Date.now() + 120_000) return null;
          return { ...nested, id: String(id), startTime: nested.startTime ?? nested.startedAt ?? nested.createdAt };
        }).filter((value) => value !== null) as Record<string, unknown>[];

        if (candidates.length === 1) remoteJob = candidates[0];
        else {
          await db.syncSubmission.updateMany({
            where: { id: submission.id, status: { in: ['SUBMITTING', 'UNKNOWN'] } },
            data: {
              status: 'UNKNOWN',
              lastCheckedAt: new Date(),
              errorSummary: candidates.length > 1
                ? 'Multiple provider jobs match the reservation time window; automatic correlation was withheld to avoid attaching the wrong migration.'
                : 'No uniquely matching provider job was found yet. The reservation remains blocked against duplicate submission.',
            },
          });
          checked += 1;
          unresolved += 1;
          continue;
        }
      }

      const externalId = remoteJob?.id ?? remoteJob?.jobId;
      const returnedConnectionId = remoteJob?.connectionId;
      if (submission.externalJobId && !submission.externalJobIdVerified && returnedConnectionId != null && String(returnedConnectionId) !== submission.pipeline.externalConnectionId) {
        throw new Error('The supplied provider job belongs to a different connection; automatic recovery was withheld.');
      }
      if (submission.externalJobId && !submission.externalJobIdVerified && returnedConnectionId == null) {
        throw new Error('The provider job detail response omitted its connection ID; manual recovery requires verifiable connection ownership.');
      }
      if (externalId == null) {
        await db.syncSubmission.updateMany({
          where: { id: submission.id, status: { in: ['SUBMITTING', 'UNKNOWN'] } },
          data: { status: 'UNKNOWN', lastCheckedAt: new Date(), errorSummary: 'Provider job lookup returned no usable job identifier.' },
        });
        checked += 1;
        unresolved += 1;
        continue;
      }

      const existing = await db.jobRun.findFirst({
        where: { organizationId: submission.organizationId, requestKey: submission.requestKey },
        select: { id: true },
      });
      if (!existing) {
        const status = parseProviderJobStatus(remoteJob?.status) ?? 'PENDING';
        const startedAt = parseProviderDate(remoteJob?.startTime ?? remoteJob?.startedAt);
        const finishedAt = parseProviderDate(remoteJob?.finishTime ?? remoteJob?.finishedAt);
        const bytes = parseProviderCounter(remoteJob?.bytesSynced);
        const rows = parseProviderCounter(remoteJob?.rowsSynced);
        await db.$transaction(async tx => {
          await tx.jobRun.create({
            data: {
              organizationId: submission.organizationId,
              pipelineId: submission.pipelineId,
              externalJobId: String(externalId),
              status,
              jobType: 'sync',
              startedAt,
              finishedAt,
              ...(bytes != null ? { bytesSynced: bytes } : {}),
              ...(rows != null ? { rowsSynced: rows } : {}),
              attemptNumber: submission.retryOfJobId
                ? ((await tx.jobRun.findUnique({ where: { id: submission.retryOfJobId }, select: { attemptNumber: true } }))?.attemptNumber ?? 1) + 1
                : 1,
              retryOfJobId: submission.retryOfJobId,
              requestKey: submission.requestKey,
            },
          });
          const submissionUpdate = await tx.syncSubmission.updateMany({
            where: { id: submission.id, status: { in: ['SUBMITTING', 'UNKNOWN'] }, externalJobId: submission.externalJobId },
            data: { status: 'ACCEPTED', externalJobId: String(externalId), externalJobIdVerified: true, acceptedAt: new Date(), lastCheckedAt: new Date(), errorSummary: null },
          });
          if (!submissionUpdate.count) throw new Error('The submission changed while provider recovery was running.');
          await tx.auditEvent.create({
            data: {
              organizationId: submission.organizationId,
              action: 'pipeline.sync.recovered',
              resourceType: 'SyncSubmission',
              resourceId: submission.id,
              metadata: { externalJobId: String(externalId), recoverySource: 'provider_job_reconciliation' },
            },
          });
        });
      } else {
        await db.syncSubmission.update({
          where: { id: submission.id },
          data: { status: 'ACCEPTED', externalJobId: String(externalId), acceptedAt: new Date(), lastCheckedAt: new Date(), errorSummary: null },
        });
      }
      checked += 1;
      recovered += 1;
    } catch (error) {
      await db.syncSubmission.updateMany({
        where: { id: submission.id, status: { in: ['SUBMITTING', 'UNKNOWN'] } },
        data: {
          status: 'UNKNOWN',
          lastCheckedAt: new Date(),
          errorSummary: (error instanceof Error ? error.message : 'Provider submission reconciliation failed').slice(0, 1000),
        },
      });
      checked += 1;
      unresolved += 1;
    }
  }
  return { candidates: submissions.length, checked, recovered, unresolved };
}


type AlertTrigger = {
  dedupeKey: string;
  pipelineId?: string;
  jobId?: string;
  title: string;
  description: string;
  context?: Record<string, unknown>;
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function evaluateAlerts() {
  const rules = await db.alertRule.findMany({ orderBy: { updatedAt: 'asc' }, take: 25 });
  let evaluated = 0;
  let opened = 0;
  let refreshed = 0;
  let resolved = 0;

  for (const rule of rules) {
    const now = new Date();
    if (!rule.enabled) {
      const disabled = await db.alertIncident.updateMany({ where: { ruleId: rule.id, status: { in: ['OPEN', 'ACKNOWLEDGED'] } }, data: { status: 'RESOLVED', resolvedAt: now } });
      await db.alertRule.updateMany({ where: { id: rule.id }, data: { updatedAt: now } });
      if (disabled.count) await db.auditEvent.create({ data: { organizationId: rule.organizationId, action: 'alert.incident.auto_resolved', resourceType: 'AlertRule', resourceId: rule.id, metadata: { count: disabled.count, reason: 'rule_disabled' } } });
      resolved += disabled.count;
      evaluated += 1;
      continue;
    }
    const cutoff = new Date(now.getTime() - Math.max(1, rule.windowMinutes) * 60_000);
    const pipelines = await db.pipeline.findMany({
      where: { organizationId: rule.organizationId, ...(rule.pipelineId ? { id: rule.pipelineId } : {}) },
      select: { id: true, name: true },
      take: 25,
    });
    const triggers: AlertTrigger[] = [];

    if (rule.type === 'REPEATED_FAILURES') {
      for (const pipeline of pipelines) {
        const failures = await db.jobRun.findMany({
          where: { organizationId: rule.organizationId, pipelineId: pipeline.id, status: { in: ['FAILED', 'INCOMPLETE'] }, createdAt: { gte: cutoff } },
          orderBy: { createdAt: 'desc' }, take: Math.min(100, Math.max(rule.threshold, 1)),
          select: { id: true, errorSummary: true, createdAt: true },
        });
        if (failures.length >= rule.threshold) triggers.push({
          dedupeKey: `repeated-failures:${rule.id}:${pipeline.id}`,
          pipelineId: pipeline.id,
          jobId: failures[0].id,
          title: `Repeated migration failures: ${pipeline.name}`,
          description: `${failures.length} failed or incomplete runs were recorded in the last ${rule.windowMinutes} minutes.`,
          context: { failureCount: failures.length, windowMinutes: rule.windowMinutes, recentErrors: failures.slice(0, 3).map(item => item.errorSummary).filter(Boolean) },
        });
      }
    }

    if (rule.type === 'NO_SUCCESS') {
      for (const pipeline of pipelines) {
        const [latestJob, latestSuccess] = await Promise.all([
          db.jobRun.findFirst({ where: { organizationId: rule.organizationId, pipelineId: pipeline.id }, orderBy: { createdAt: 'desc' }, select: { id: true, createdAt: true } }),
          db.jobRun.findFirst({ where: { organizationId: rule.organizationId, pipelineId: pipeline.id, status: 'SUCCEEDED' }, orderBy: { finishedAt: 'desc' }, select: { id: true, finishedAt: true, createdAt: true } }),
        ]);
        if (latestJob && (!latestSuccess || (latestSuccess.finishedAt ?? latestSuccess.createdAt) < cutoff)) triggers.push({
          dedupeKey: `no-success:${rule.id}:${pipeline.id}`,
          pipelineId: pipeline.id,
          jobId: latestJob.id,
          title: `No successful migration: ${pipeline.name}`,
          description: `No successful run has been recorded within the last ${rule.windowMinutes} minutes.`,
          context: { windowMinutes: rule.windowMinutes, lastSuccessfulAt: latestSuccess?.finishedAt?.toISOString() ?? null },
        });
      }
    }

    if (rule.type === 'LONG_RUNNING' || rule.type === 'STALE_TELEMETRY') {
      const jobs = await db.jobRun.findMany({
        where: {
          organizationId: rule.organizationId,
          ...(rule.pipelineId ? { pipelineId: rule.pipelineId } : {}),
          status: { in: [...activeStatuses] },
          startedAt: { lt: cutoff },
        },
        include: { pipeline: { select: { name: true } } },
        take: 25,
      });
      for (const job of jobs) {
        if (rule.type === 'LONG_RUNNING') triggers.push({
          dedupeKey: `long-running:${rule.id}:${job.id}`,
          pipelineId: job.pipelineId, jobId: job.id,
          title: `Migration running unusually long: ${job.pipeline.name}`,
          description: `This migration has been active for longer than ${rule.windowMinutes} minutes.`,
          context: { jobStatus: job.status, startedAt: job.startedAt?.toISOString() ?? null },
        });
        else {
          const latest = await db.metricObservation.findFirst({
            where: { organizationId: rule.organizationId, jobId: job.id },
            orderBy: { observedAt: 'desc' }, select: { observedAt: true, metricKey: true },
          });
          if (latest && latest.observedAt < cutoff) triggers.push({
            dedupeKey: `stale-telemetry:${rule.id}:${job.id}`,
            pipelineId: job.pipelineId, jobId: job.id,
            title: `Migration telemetry is stale: ${job.pipeline.name}`,
            description: `Provider telemetry stopped updating at least ${rule.windowMinutes} minutes ago.`,
            context: { lastObservedAt: latest.observedAt.toISOString(), metricKey: latest.metricKey },
          });
        }
      }
    }

    if (rule.type === 'THROUGHPUT_REGRESSION') {
      const jobs = await db.jobRun.findMany({
        where: { organizationId: rule.organizationId, ...(rule.pipelineId ? { pipelineId: rule.pipelineId } : {}), status: { in: [...activeStatuses] } },
        include: { pipeline: { select: { name: true } } },
        take: 25,
      });
      for (const job of jobs) {
        const samples = await db.metricObservation.findMany({
          where: { organizationId: rule.organizationId, jobId: job.id, metricKey: 'bytes_synced', quality: 'OBSERVED', numericValue: { not: null } },
          orderBy: { observedAt: 'desc' }, take: 8,
          select: { numericValue: true, observedAt: true },
        });
        const regression = detectThroughputRegression(
          samples.map(sample => ({ value: sample.numericValue?.toString() ?? '', observedAt: sample.observedAt })),
          rule.threshold,
        );
        if (regression) triggers.push({
          dedupeKey: `throughput-regression:${rule.id}:${job.id}`,
          pipelineId: job.pipelineId, jobId: job.id,
          title: `Migration throughput regressed: ${job.pipeline.name}`,
          description: `Observed byte throughput is ${Math.round(regression.dropPercent)}% below the recent baseline.`,
          context: { ...regression, dropPercent: Math.round(regression.dropPercent) },
        });
      }
    }

    const activeKeys = new Set(triggers.map(trigger => trigger.dedupeKey));
    for (const trigger of triggers) {
      const existing = await db.alertIncident.findUnique({
        where: { organizationId_dedupeKey: { organizationId: rule.organizationId, dedupeKey: trigger.dedupeKey } },
      });
      if (existing && existing.status !== 'RESOLVED') {
        await db.alertIncident.update({ where: { id: existing.id }, data: { lastSeenAt: now, description: trigger.description, context: trigger.context as Prisma.InputJsonObject | undefined } });
        refreshed += 1;
        continue;
      }

      const incident = await db.alertIncident.upsert({
        where: { organizationId_dedupeKey: { organizationId: rule.organizationId, dedupeKey: trigger.dedupeKey } },
        create: {
          organizationId: rule.organizationId, ruleId: rule.id, pipelineId: trigger.pipelineId, jobId: trigger.jobId,
          dedupeKey: trigger.dedupeKey, severity: rule.severity, title: trigger.title, description: trigger.description,
          context: trigger.context as Prisma.InputJsonObject | undefined,
        },
        update: {
          status: 'OPEN', severity: rule.severity, title: trigger.title, description: trigger.description,
          firstSeenAt: now, lastSeenAt: now, acknowledgedAt: null, resolvedAt: null,
          pipelineId: trigger.pipelineId, jobId: trigger.jobId,
          context: trigger.context as Prisma.InputJsonObject | undefined,
        },
      });
      await db.auditEvent.create({
        data: {
          organizationId: rule.organizationId,
          action: existing ? 'alert.incident.reopened' : 'alert.incident.opened',
          resourceType: 'AlertIncident',
          resourceId: incident.id,
          metadata: { ruleId: rule.id, ruleType: rule.type, severity: rule.severity },
        },
      });
      const members = await db.organizationMember.findMany({ where: { organizationId: rule.organizationId }, select: { userId: true } });
      if (members.length) await db.notification.createMany({
        data: members.map(member => ({
          organizationId: rule.organizationId, userId: member.userId, type: 'ALERT',
          message: `${rule.severity}: ${incident.title}`,
        })),
      });
      opened += 1;
    }

    const result = await db.alertIncident.updateMany({
      where: { ruleId: rule.id, status: { in: ['OPEN', 'ACKNOWLEDGED'] }, dedupeKey: { notIn: [...activeKeys] } },
      data: { status: 'RESOLVED', resolvedAt: now },
    });
    if (result.count) await db.auditEvent.create({ data: { organizationId: rule.organizationId, action: 'alert.incident.auto_resolved', resourceType: 'AlertRule', resourceId: rule.id, metadata: { count: result.count, reason: 'condition_cleared' } } });
    resolved += result.count;
    await db.alertRule.updateMany({ where: { id: rule.id }, data: { updatedAt: now } });
    evaluated += 1;
  }
  return { rulesEvaluated: evaluated, opened, refreshed, resolved };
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
    const submissions = await reconcileSyncSubmissions();
    const reconciliation = await reconcileJobs();
    const alerts = await evaluateAlerts();
    const retention = await applyRetention();
    return NextResponse.json({ ok: true, events, submissions, reconciliation, alerts, retention, completedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: 'Observability worker failed.' }, { status: 500 });
  }
}

export async function GET(request: Request) { return runWorker(request); }
export async function POST(request: Request) { return runWorker(request); }
