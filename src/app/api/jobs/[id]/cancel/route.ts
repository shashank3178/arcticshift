import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { DataServiceApiError, engineFor } from '@/lib/data-service/client';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const activeStatuses = ['PENDING', 'QUEUED', 'RUNNING'];

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const job = await db.jobRun.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { pipeline: { include: { source: { select: { installationId: true } } } } },
  });
  if (!job) return apiError('JOB_NOT_FOUND', 'The migration run was not found in this workspace.', 404);
  if (!activeStatuses.includes(job.status)) {
    return apiError('JOB_NOT_CANCELLABLE', 'Only pending or running migrations can be cancelled.', 409, {
      currentStatus: job.status,
    });
  }

  try {
    const client = await engineFor(auth.org.id, job.pipeline.source.installationId);
    const result = await client.request<Record<string, unknown>>(
      `jobs/${encodeURIComponent(job.externalJobId)}/cancel`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    await db.auditEvent.create({
      data: {
        organizationId: auth.org.id,
        userId: auth.user.id,
        action: 'pipeline.sync.cancel_requested',
        resourceType: 'JobRun',
        resourceId: job.id,
        metadata: { externalJobId: job.externalJobId },
      },
    });
    return NextResponse.json({
      accepted: true,
      jobId: job.id,
      externalJobId: job.externalJobId,
      providerResponse: result,
      message: 'Cancellation was requested. The final state will be confirmed by provider reconciliation.',
    }, { status: 202 });
  } catch (error) {
    if (error instanceof DataServiceApiError && [404, 409].includes(error.status)) {
      return apiError('JOB_CANCELLATION_REJECTED', 'The provider could not cancel this migration. It may already be terminal or cancellation may not be supported.', error.status);
    }
    return apiError('JOB_CANCELLATION_FAILED', 'The connected service could not confirm the cancellation request.', 502, {
      suggestion: 'Check the provider job before retrying. A timeout does not prove that cancellation was rejected.',
    });
  }
}
