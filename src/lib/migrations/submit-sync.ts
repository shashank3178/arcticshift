import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { engineFor, DataServiceApiError } from '@/lib/data-service/client';

const activeStatuses = ['PENDING', 'QUEUED', 'RUNNING'] as const;
const unresolvedStatuses = ['SUBMITTING', 'UNKNOWN'] as const;

export function isDefiniteSubmissionRejection(error: unknown) {
  return error instanceof DataServiceApiError && error.status >= 400 && error.status < 500 && error.status !== 408;
}

export class SyncSubmissionError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly httpStatus: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'SyncSubmissionError';
  }
}

type SubmitSyncInput = {
  organizationId: string;
  userId: string;
  pipelineId: string;
  requestKey?: string;
  kind?: 'RUN' | 'RETRY';
  retryOfJobId?: string;
};

function serializedJob(job: Record<string, unknown>) {
  return {
    ...job,
    bytesSynced: typeof job.bytesSynced === 'bigint' ? job.bytesSynced.toString() : job.bytesSynced ?? null,
    rowsSynced: typeof job.rowsSynced === 'bigint' ? job.rowsSynced.toString() : job.rowsSynced ?? null,
  };
}

async function replaySubmission(organizationId: string, requestKey: string, pipelineId: string) {
  const submission = await db.syncSubmission.findUnique({
    where: { organizationId_requestKey: { organizationId, requestKey } },
  });
  if (!submission) return null;
  if (submission.pipelineId !== pipelineId) {
    throw new SyncSubmissionError('This idempotency key is already assigned to another pipeline.', 'IDEMPOTENCY_KEY_CONFLICT', 409);
  }
  if (submission.status === 'ACCEPTED') {
    const job = await db.jobRun.findFirst({
      where: { organizationId, requestKey },
      include: { pipeline: { select: { id: true, name: true } } },
    });
    if (job) return { job: serializedJob(job as unknown as Record<string, unknown>), submission, reused: true };
    throw new SyncSubmissionError('The provider accepted this sync, but its local job record is still being recovered.', 'SYNC_ACCEPTED_RECOVERY_PENDING', 409, { submissionId: submission.id });
  }
  if (submission.status === 'REJECTED') {
    throw new SyncSubmissionError(submission.errorSummary ?? 'The provider rejected this sync submission.', 'SYNC_SUBMISSION_REJECTED', 409, { submissionId: submission.id });
  }
  throw new SyncSubmissionError(
    'A previous sync submission has an unresolved provider outcome. ArcticShift has blocked another submission to prevent a duplicate migration.',
    'SYNC_SUBMISSION_UNRESOLVED',
    409,
    { submissionId: submission.id, status: submission.status, retryAfterSeconds: 30 },
  );
}

export async function submitPipelineSync(input: SubmitSyncInput) {
  const requestKey = input.requestKey ?? randomUUID();
  const kind = input.kind ?? 'RUN';
  const existing = await replaySubmission(input.organizationId, requestKey, input.pipelineId);
  if (existing) return existing;

  const pipeline = await db.pipeline.findFirst({
    where: { id: input.pipelineId, organizationId: input.organizationId },
    include: {
      source: { select: { installationId: true } },
      destination: { select: { installationId: true } },
    },
  });
  if (!pipeline) throw new SyncSubmissionError('Pipeline not found in this workspace.', 'PIPELINE_NOT_FOUND', 404);
  if (pipeline.source.installationId !== pipeline.destination.installationId) {
    throw new SyncSubmissionError('Pipeline resources are not on the same installation.', 'INSTALLATION_MISMATCH', 400);
  }

  if (input.retryOfJobId) {
    const original = await db.jobRun.findFirst({
      where: { id: input.retryOfJobId, organizationId: input.organizationId, pipelineId: pipeline.id },
    });
    if (!original) throw new SyncSubmissionError('The original migration run was not found in this workspace.', 'JOB_NOT_FOUND', 404);
    if (!['FAILED', 'INCOMPLETE'].includes(original.status)) {
      throw new SyncSubmissionError('Only failed or incomplete migration runs can be retried.', 'JOB_NOT_RETRYABLE', 409);
    }
  }

  const client = await engineFor(input.organizationId, pipeline.source.installationId);
  let reservation: { record: Awaited<ReturnType<typeof db.syncSubmission.create>>; created: boolean };
  try {
    reservation = await db.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Pipeline" WHERE "id" = ${pipeline.id} FOR UPDATE`;
      if (!locked.length) throw new SyncSubmissionError('The pipeline was removed before submission.', 'PIPELINE_NOT_FOUND', 404);

      const replay = await tx.syncSubmission.findUnique({
        where: { organizationId_requestKey: { organizationId: input.organizationId, requestKey } },
      });
      if (replay) {
        if (replay.pipelineId !== pipeline.id) throw new SyncSubmissionError('This idempotency key is already assigned to another pipeline.', 'IDEMPOTENCY_KEY_CONFLICT', 409);
        return { record: replay, created: false };
      }

      const legacyReplay = await tx.jobRun.findFirst({
        where: { organizationId: input.organizationId, requestKey },
        include: { pipeline: { select: { id: true, name: true } } },
      });
      if (legacyReplay) throw new SyncSubmissionError('This idempotency key already belongs to an existing migration.', 'IDEMPOTENCY_KEY_CONFLICT', 409);

      const unresolved = await tx.syncSubmission.findFirst({
        where: { pipelineId: pipeline.id, status: { in: [...unresolvedStatuses] } },
        orderBy: { createdAt: 'desc' },
      });
      if (unresolved) {
        throw new SyncSubmissionError(
          'A previous sync submission has an unresolved provider outcome. Resolve it before starting another migration.',
          'SYNC_SUBMISSION_UNRESOLVED',
          409,
          { submissionId: unresolved.id, status: unresolved.status },
        );
      }

      const active = await tx.jobRun.findFirst({
        where: { pipelineId: pipeline.id, organizationId: input.organizationId, status: { in: [...activeStatuses] } },
        orderBy: { createdAt: 'desc' },
      });
      if (active) throw new SyncSubmissionError('A sync for this pipeline is already pending or running.', 'SYNC_ALREADY_RUNNING', 409, { jobId: active.id });

      const record = await tx.syncSubmission.create({
        data: {
          organizationId: input.organizationId,
          pipelineId: pipeline.id,
          requestKey,
          kind,
          retryOfJobId: input.retryOfJobId,
          status: 'SUBMITTING',
        },
      });
      return { record, created: true };
    }, { maxWait: 10_000, timeout: 15_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const replay = await replaySubmission(input.organizationId, requestKey, pipeline.id);
      if (replay) return replay;
    }
    throw error;
  }

  if (!reservation.created) {
    const replay = await replaySubmission(input.organizationId, requestKey, pipeline.id);
    if (replay) return replay;
    throw new SyncSubmissionError('The prior reservation no longer exists. Start a new request with a fresh idempotency key.', 'SYNC_SUBMISSION_RESERVATION_MISSING', 409);
  }
  const reservedRecord = reservation.record;

  let external: { jobId?: string | number };
  try {
    external = await client.request<{ jobId?: string | number }>('jobs', {
      method: 'POST',
      body: JSON.stringify({ connectionId: pipeline.externalConnectionId, jobType: 'sync' }),
    });
    if (external.jobId == null || String(external.jobId).trim() === '') {
      throw new Error('The provider response did not include a job identifier.');
    }
  } catch (error) {
    const definiteRejection = isDefiniteSubmissionRejection(error);
    const summary = (error instanceof Error ? error.message : 'Unknown provider submission error').slice(0, 1000);
    await db.syncSubmission.updateMany({
      where: { id: reservedRecord.id, status: 'SUBMITTING' },
      data: {
        status: definiteRejection ? 'REJECTED' : 'UNKNOWN',
        errorSummary: summary,
        lastCheckedAt: new Date(),
      },
    });
    if (definiteRejection) {
      throw new SyncSubmissionError('The provider rejected the sync request. Correct the provider or connection error before submitting again.', 'SYNC_SUBMISSION_REJECTED', 502, { submissionId: reservedRecord.id });
    }
    throw new SyncSubmissionError(
      'The provider outcome is uncertain. ArcticShift has recorded the submission and blocked duplicate starts while it reconciles the provider job.',
      'SYNC_SUBMISSION_UNKNOWN',
      409,
      { submissionId: reservedRecord.id, status: 'UNKNOWN' },
    );
  }

  try {
    const result = await db.$transaction(async tx => {
      const job = await tx.jobRun.create({
        data: {
          organizationId: input.organizationId,
          pipelineId: pipeline.id,
          externalJobId: String(external.jobId),
          status: 'PENDING',
          jobType: 'sync',
          attemptNumber: input.retryOfJobId
            ? (await tx.jobRun.findUniqueOrThrow({ where: { id: input.retryOfJobId }, select: { attemptNumber: true } })).attemptNumber + 1
            : 1,
          retryOfJobId: input.retryOfJobId,
          requestKey,
        },
        include: { pipeline: { select: { id: true, name: true } } },
      });
      await tx.syncSubmission.update({
        where: { id: reservedRecord.id },
        data: { status: 'ACCEPTED', externalJobId: String(external.jobId), externalJobIdVerified: true, acceptedAt: new Date(), lastCheckedAt: new Date(), errorSummary: null },
      });
      await tx.pipeline.update({ where: { id: pipeline.id }, data: { status: 'ACTIVE' } });
      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          userId: input.userId,
          action: kind === 'RETRY' ? 'pipeline.sync.retried' : 'pipeline.sync.started',
          resourceType: 'JobRun',
          resourceId: job.id,
          metadata: { submissionId: reservedRecord.id, retryOfJobId: input.retryOfJobId ?? null, requestKey },
        },
      });
      return job;
    }, { maxWait: 10_000, timeout: 15_000 });
    return { job: serializedJob(result as unknown as Record<string, unknown>), submission: { id: reservedRecord.id, status: 'ACCEPTED' }, reused: false };
  } catch {
    await db.syncSubmission.updateMany({
      where: { id: reservedRecord.id, status: 'SUBMITTING' },
      data: {
        status: 'UNKNOWN',
        externalJobId: String(external.jobId),
        externalJobIdVerified: true,
        errorSummary: 'Provider returned a job ID, but local persistence failed. Reconciliation is required before another submission.',
        lastCheckedAt: new Date(),
      },
    });
    throw new SyncSubmissionError(
      'The provider created a job, but ArcticShift could not finish saving its local record. The submission is preserved for recovery and duplicate starts are blocked.',
      'SYNC_ACCEPTED_RECOVERY_PENDING',
      409,
      { submissionId: reservedRecord.id, externalJobId: String(external.jobId), status: 'UNKNOWN' },
    );
  }
}
