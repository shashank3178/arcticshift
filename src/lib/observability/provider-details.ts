import type { Prisma } from '@prisma/client';
import { parseProviderCounter, parseProviderDate, parseProviderJobStatus } from '@/lib/observability/airbyte';

type JsonRecord = Record<string, unknown>;
type JobIdentity = { id: string; organizationId: string };

function record(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : null;
}
function first(...values: unknown[]) { return values.find(value => value !== undefined && value !== null); }
function text(value: unknown, max = 500): string | null {
  return typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, max) : null;
}
function metric(value: unknown) { return parseProviderCounter(value); }

/**
 * Persist attempt and stream details only when the provider actually returns them.
 * Airbyte Cloud/Core versions differ; this adapter accepts known wrapper variants
 * but never synthesizes stream/attempt records from job-level counters.
 */
export async function persistProviderExecutionDetails(
  tx: Prisma.TransactionClient,
  job: JobIdentity,
  response: JsonRecord,
  observedAt: Date,
) {
  const root = record(response.job) ?? response;
  // Airbyte protocol estimates arrive as TRACE/ESTIMATE envelopes. Some
  // execution-service versions expose them alongside job details; consume
  // only structured messages actually returned by the provider.
  const attemptsValue = first(root.attempts, response.attempts);
  const messageArrays: unknown[] = [
    response.messages, response.traceMessages, response.trace_messages,
    root.messages, root.traceMessages, root.trace_messages,
  ];
  if (Array.isArray(attemptsValue)) {
    for (const item of attemptsValue) {
      const wrapper = record(item);
      const attempt = record(wrapper?.attempt) ?? wrapper;
      if (attempt) messageArrays.push(attempt.messages, attempt.traceMessages, attempt.trace_messages);
    }
  }
  let attemptsPersisted = 0;
  let streamMetricsPersisted = 0;
  for (const values of messageArrays) {
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      const envelope = record(value);
      const trace = record(envelope?.trace) ?? record(envelope?.trace_message);
      const estimate = record(trace?.estimate);
      if (!estimate ||
          String(envelope?.type ?? '').toUpperCase() !== 'TRACE' ||
          String(trace?.type ?? '').toUpperCase() !== 'ESTIMATE' ||
          String(estimate.type ?? '').toUpperCase() !== 'STREAM') continue;
      const streamName = text(estimate.name, 255);
      if (!streamName) continue;
      const namespace = text(estimate.namespace, 255);
      const emittedAt = parseProviderDate(trace.emitted_at ?? trace.emittedAt) ?? observedAt;
      const estimates: Array<[string, unknown, string]> = [
        ['estimated_rows', estimate.row_estimate ?? estimate.rowEstimate, 'records'],
        ['estimated_bytes', estimate.byte_estimate ?? estimate.byteEstimate, 'bytes'],
      ];
      for (const [metricKey, raw, unit] of estimates) {
        const value = metric(raw);
        if (value == null || value.toString().length > 32) continue;
        await tx.streamMetricObservation.create({
          data: {
            jobId: job.id, streamName, namespace, metricKey,
            numericValue: value.toString(), unit, sourceKind: 'AIRBYTE_TRACE',
            quality: 'ESTIMATE', observedAt: emittedAt,
            dimensions: { estimateType: 'STREAM', protocolMessage: 'AirbyteEstimateTraceMessage' } as Prisma.InputJsonObject,
          },
        });
        streamMetricsPersisted += 1;
      }
    }
  }
  if (!Array.isArray(attemptsValue)) return { attempts: 0, streamMetrics: streamMetricsPersisted };
  for (let index = 0; index < attemptsValue.length; index += 1) {
    const wrapper = record(attemptsValue[index]);
    if (!wrapper) continue;
    const attempt = record(wrapper.attempt) ?? wrapper;
    const numberValue = first(attempt.attemptNumber, attempt.attempt, wrapper.attemptNumber, index + 1);
    const attemptNumber = Number(numberValue);
    if (!Number.isSafeInteger(attemptNumber) || attemptNumber < 1) continue;

    const incomingStatus = parseProviderJobStatus(attempt.status) ?? 'UNKNOWN';
    const existingAttempt = await tx.jobAttempt.findUnique({
      where: { jobId_attemptNumber: { jobId: job.id, attemptNumber } },
      select: { status: true },
    });
    const terminalAttemptStatuses = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'INCOMPLETE'];
    const status = existingAttempt && (
      terminalAttemptStatuses.includes(existingAttempt.status) ||
      (existingAttempt.status !== 'UNKNOWN' && incomingStatus === 'UNKNOWN')
    ) ? existingAttempt.status : incomingStatus;
    const startedAt = parseProviderDate(first(attempt.startedAt, attempt.startTime));
    const finishedAt = parseProviderDate(first(attempt.finishedAt, attempt.finishTime, attempt.endedAt));
    const bytes = metric(first(attempt.bytesCommitted, attempt.bytesSynced, record(attempt.stats)?.bytesCommitted));
    const rows = metric(first(attempt.recordsCommitted, attempt.rowsSynced, record(attempt.stats)?.recordsCommitted));
    const externalAttemptId = text(first(attempt.id, attempt.attemptId, wrapper.id), 200);
    const errorSummary = text(first(attempt.failureReason, attempt.errorMessage, attempt.message), 1000);

    await tx.jobAttempt.upsert({
      where: { jobId_attemptNumber: { jobId: job.id, attemptNumber } },
      create: {
        jobId: job.id, attemptNumber, externalAttemptId, status,
        startedAt, finishedAt, bytesSynced: bytes, rowsSynced: rows,
        errorSummary, sourceKind: 'PROVIDER_API', observedAt,
      },
      update: {
        ...(externalAttemptId ? { externalAttemptId } : {}),
        status,
        ...(startedAt ? { startedAt } : {}),
        ...(finishedAt ? { finishedAt } : {}),
        ...(bytes != null ? { bytesSynced: bytes } : {}),
        ...(rows != null ? { rowsSynced: rows } : {}),
        ...(errorSummary ? { errorSummary } : {}),
        sourceKind: 'PROVIDER_API',
        observedAt,
      },
    });
    attemptsPersisted += 1;

    const streamValues = first(attempt.streamStats, attempt.stream_stats, attempt.streams, record(attempt.stats)?.streamStats);
    if (!Array.isArray(streamValues)) continue;
    for (const item of streamValues) {
      const stream = record(item);
      if (!stream) continue;
      const descriptor = record(stream.stream) ?? stream;
      const stats = record(stream.stats) ?? record(stream.streamStats) ?? stream;
      const streamName = text(first(descriptor.name, stream.streamName, stream.name), 255);
      if (!streamName) continue;
      const namespace = text(first(descriptor.namespace, descriptor.streamNamespace, stream.namespace, stream.streamNamespace), 255);
      const candidates: Array<[string, unknown, string]> = [
        ['bytes_committed', first(stats.bytesCommitted, stats.bytesSynced), 'bytes'],
        ['records_committed', first(stats.recordsCommitted, stats.rowsSynced), 'records'],
        ['bytes_emitted', first(stats.bytesEmitted), 'bytes'],
        ['records_emitted', first(stats.recordsEmitted), 'records'],
      ];
      for (const [metricKey, rawValue, unit] of candidates) {
        const value = metric(rawValue);
        // Decimal(38,6) supports at most 32 integer digits; retain larger exact
        // counters in BigInt attempt fields rather than overflowing a metric row.
        if (value == null || value.toString().length > 32) continue;
        const latest = await tx.streamMetricObservation.findFirst({
          where: { jobId: job.id, attemptNumber, streamName, namespace, metricKey },
          orderBy: { observedAt: 'desc' },
          select: { numericValue: true, observedAt: true },
        });
        if (latest?.numericValue?.toString() === value.toString() &&
            observedAt.getTime() - latest.observedAt.getTime() < 60_000) continue;
        await tx.streamMetricObservation.create({
          data: {
            jobId: job.id, attemptNumber, streamName, namespace, metricKey,
            numericValue: value.toString(), unit, sourceKind: 'PROVIDER_API',
            quality: 'OBSERVED', observedAt,
            dimensions: { providerPayloadPath: 'attempt.streamStats' } as Prisma.InputJsonObject,
          },
        });
        streamMetricsPersisted += 1;
      }
    }
  }
  return { attempts: attemptsPersisted, streamMetrics: streamMetricsPersisted };
}
