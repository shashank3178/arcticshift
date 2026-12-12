import { randomUUID } from 'node:crypto';
import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const activeStatuses = ['PENDING', 'QUEUED', 'RUNNING'] as const;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const pipeline = await db.pipeline.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { source: { select: { installationId: true } }, destination: { select: { installationId: true } } },
  });
  if (!pipeline) return apiError('PIPELINE_NOT_FOUND', 'Pipeline not found in this workspace.', 404);
  if (pipeline.source.installationId !== pipeline.destination.installationId) {
    return apiError('INSTALLATION_MISMATCH', 'Pipeline resources are not on the same installation.', 400);
  }

  const requestKey = request.headers.get('idempotency-key') ?? randomUUID();
  if (!z.string().uuid().safeParse(requestKey).success) {
    return apiError('INVALID_IDEMPOTENCY_KEY', 'Provide a valid UUID idempotency key.', 400);
  }
  const replay = await db.jobRun.findFirst({
    where: { organizationId: auth.org.id, requestKey },
    include: { pipeline: { select: { id: true, name: true } } },
  });
  if (replay) return NextResponse.json({ job: { ...replay, bytesSynced: replay.bytesSynced?.toString() ?? null, rowsSynced: replay.rowsSynced?.toString() ?? null }, reused: true });

  try {
    const client = await engineFor(auth.org.id, pipeline.source.installationId);
    const result = await db.$transaction(async tx => {
      // This lock is shared with the retry endpoint, so ordinary runs and retries
      // cannot pass the active-job check concurrently for the same pipeline.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Pipeline" WHERE "id" = ${pipeline.id} FOR UPDATE`;
      if (!locked.length) throw new Error('The pipeline was removed before the sync could start.');

      const existingRequest = await tx.jobRun.findFirst({
        where: { organizationId: auth.org.id, requestKey },
        include: { pipeline: { select: { id: true, name: true } } },
      });
      if (existingRequest) return { job: existingRequest, reused: true };

      const activeJob = await tx.jobRun.findFirst({
        where: { pipelineId: pipeline.id, organizationId: auth.org.id, status: { in: [...activeStatuses] } },
        orderBy: { createdAt: 'desc' },
      });
      if (activeJob) throw Object.assign(new Error('A sync for this pipeline is already pending or running.'), { code: 'SYNC_ALREADY_RUNNING', jobId: activeJob.id });

      const external = await client.request<{ jobId?: string | number }>('jobs', {
        method: 'POST',
        body: JSON.stringify({ connectionId: pipeline.externalConnectionId, jobType: 'sync' }),
      });
      if (external.jobId == null || String(external.jobId).trim() === '') {
        throw new Error('The connected service did not return a usable job ID.');
      }

      const job = await tx.jobRun.create({
        data: {
          organizationId: auth.org.id,
          pipelineId: pipeline.id,
          externalJobId: String(external.jobId),
          status: 'PENDING',
          jobType: 'sync',
          requestKey,
        },
        include: { pipeline: { select: { id: true, name: true } } },
      });
      await tx.pipeline.update({ where: { id: pipeline.id }, data: { status: 'ACTIVE' } });
      await tx.auditEvent.create({
        data: { organizationId: auth.org.id, userId: auth.user.id, action: 'pipeline.sync.started', resourceType: 'JobRun', resourceId: job.id },
      });
      return { job, reused: false };
    }, { maxWait: 10_000, timeout: 55_000 });

    return NextResponse.json({
      job: { ...result.job, bytesSynced: result.job.bytesSynced?.toString() ?? null, rowsSynced: result.job.rowsSynced?.toString() ?? null },
      reused: result.reused,
    }, { status: result.reused ? 200 : 201 });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'SYNC_ALREADY_RUNNING') {
      return apiError('SYNC_ALREADY_RUNNING', 'A sync for this pipeline is already pending or running.', 409, {
        suggestion: 'Open the active migration run instead of starting another sync.',
      });
    }
    return apiError('DATA_SYNC_START_FAILED', 'The connected service could not start this sync.', 502, {
      suggestion: 'Check installation health and the connection configuration. If the request timed out, inspect recent provider jobs before submitting another sync.',
    });
  }
}
