import { randomUUID } from 'node:crypto';
import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';
import { z } from 'zod';

export const runtime = 'nodejs';
export const maxDuration = 60;

const requestSchema = z.object({
  idempotencyKey: z.string().uuid().optional(),
});

type Context = { params: Promise<{ id: string }> };

/**
 * Retry is a new sync job on the same connection, linked to the failed run.
 * It does not pretend to restart an Airbyte attempt inside the original job.
 */
export async function POST(request: Request, { params }: Context) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const body = request.headers.get('content-length') === '0'
    ? {}
    : await request.json().catch(() => ({}));
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('INVALID_RETRY_REQUEST', 'The retry request is invalid.', 400, { issues: parsed.error.flatten() });
  }
  const idempotencyKey = parsed.data.idempotencyKey ?? request.headers.get('idempotency-key') ?? randomUUID();
  if (!z.string().uuid().safeParse(idempotencyKey).success) {
    return apiError('INVALID_IDEMPOTENCY_KEY', 'Provide a valid UUID idempotency key.', 400);
  }

  const existing = await db.jobRun.findFirst({
    where: { requestKey: idempotencyKey, organizationId: auth.org.id },
    include: { pipeline: { select: { id: true, name: true } } },
  });
  if (existing) return NextResponse.json({ job: { ...existing, bytesSynced: existing.bytesSynced?.toString() ?? null, rowsSynced: existing.rowsSynced?.toString() ?? null }, reused: true });

  const original = await db.jobRun.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { pipeline: { include: { source: { select: { installationId: true } } } } },
  });
  if (!original) return apiError('JOB_NOT_FOUND', 'The migration run was not found in this workspace.', 404);
  if (!['FAILED', 'INCOMPLETE'].includes(original.status)) {
    return apiError('JOB_NOT_RETRYABLE', 'Only failed or incomplete migration runs can be retried.', 409, {
      suggestion: 'Wait for the current run to finish, or inspect the failure before starting a new sync.',
    });
  }

  try {
    const client = await engineFor(auth.org.id, original.pipeline.source.installationId);
    // Serialize retry/start operations for this pipeline. Holding the row lock
    // across provider submission prevents concurrent requests from starting duplicates.
    const result = await db.$transaction(async tx => {
      const lockedPipeline = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Pipeline" WHERE "id" = ${original.pipelineId} FOR UPDATE`;
      if (!lockedPipeline.length) throw new Error("The pipeline was removed before the retry could start.");
      const replay = await tx.jobRun.findFirst({
        where: { requestKey: idempotencyKey, organizationId: auth.org.id },
        include: { pipeline: { select: { id: true, name: true } } },
      });
      if (replay) return { job: replay, reused: true };

      const active = await tx.jobRun.findFirst({
        where: { pipelineId: original.pipelineId, organizationId: auth.org.id, status: { in: ['PENDING', 'QUEUED', 'RUNNING'] } },
        select: { id: true },
      });
      if (active) throw Object.assign(new Error('A migration is already active for this pipeline.'), { code: 'SYNC_ALREADY_RUNNING' });

      const external = await client.request<{ jobId?: string | number }>('jobs', {
        method: 'POST',
        body: JSON.stringify({ connectionId: original.pipeline.externalConnectionId, jobType: 'sync' }),
      });
      if (external.jobId == null || String(external.jobId).trim() === '') {
        throw new Error('The connected service accepted no usable job identifier.');
      }

      const job = await tx.jobRun.create({
        data: {
          organizationId: auth.org.id,
          pipelineId: original.pipelineId,
          externalJobId: String(external.jobId),
          status: 'PENDING',
          jobType: 'sync',
          attemptNumber: original.attemptNumber + 1,
          retryOfJobId: original.id,
          requestKey: idempotencyKey,
        },
        include: { pipeline: { select: { id: true, name: true } } },
      });
      await tx.pipeline.update({ where: { id: original.pipelineId }, data: { status: 'ACTIVE' } });
      await tx.auditEvent.create({
        data: {
          organizationId: auth.org.id,
          userId: auth.user.id,
          action: 'pipeline.sync.retried',
          resourceType: 'JobRun',
          resourceId: job.id,
          metadata: { retryOfJobId: original.id, attemptNumber: job.attemptNumber },
        },
      });
      return { job, reused: false };
    }, { maxWait: 10_000, timeout: 55_000 });

    return NextResponse.json({
      job: { ...result.job, bytesSynced: result.job.bytesSynced?.toString() ?? null, rowsSynced: result.job.rowsSynced?.toString() ?? null },
      reused: result.reused,
    }, { status: result.reused ? 200 : 201 });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'SYNC_ALREADY_RUNNING') {
      return apiError('SYNC_ALREADY_RUNNING', 'A sync for this pipeline is already pending or running.', 409);
    }
    return apiError('DATA_SYNC_RETRY_FAILED', 'The connected service could not start a retry sync.', 502, {
      suggestion: 'Check the connection health and stream configuration. If the provider created a job but the request timed out, inspect recent jobs before retrying.',
    });
  }
}
