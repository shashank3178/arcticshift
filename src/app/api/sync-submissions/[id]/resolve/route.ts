import { z } from 'zod';
import { admins, requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

const schema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('provider_job_found'), externalJobId: z.string().trim().min(1).max(200) }),
  z.object({ outcome: z.literal('provider_job_not_created'), confirmation: z.literal('I_VERIFIED_NO_PROVIDER_JOB_EXISTS') }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(admins);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError('INVALID_SUBMISSION_RESOLUTION', 'Provide a valid, explicit provider outcome.', 400, { issues: parsed.error.flatten() });

  const submission = await db.syncSubmission.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { pipeline: true },
  });
  if (!submission) return apiError('SYNC_SUBMISSION_NOT_FOUND', 'The sync submission was not found in this workspace.', 404);
  if (!['SUBMITTING', 'UNKNOWN'].includes(submission.status)) {
    return apiError('SYNC_SUBMISSION_NOT_RESOLVABLE', 'Only unresolved submissions can be manually reconciled.', 409);
  }

  if (parsed.data.outcome === 'provider_job_found') {
    const externalJobId = parsed.data.externalJobId;
    const updated = await db.$transaction(async tx => {
      const result = await tx.syncSubmission.updateMany({
        where: { id: submission.id, organizationId: auth.org.id, status: { in: ['SUBMITTING', 'UNKNOWN'] } },
        data: {
          status: 'UNKNOWN',
          externalJobId,
          externalJobIdVerified: false,
          errorSummary: 'An administrator supplied the provider job ID. Automated reconciliation will verify and attach it.',
          lastCheckedAt: new Date(),
        },
      });
      if (!result.count) return false;
      await tx.auditEvent.create({
        data: {
          organizationId: auth.org.id,
          userId: auth.user.id,
          action: 'pipeline.sync.submission_provider_job_identified',
          resourceType: 'SyncSubmission',
          resourceId: submission.id,
          metadata: { externalJobId },
        },
      });
      return true;
    });
    if (!updated) return apiError('SYNC_SUBMISSION_NOT_RESOLVABLE', 'The submission changed while it was being resolved. Refresh its status.', 409);
    return NextResponse.json({ ok: true, status: 'UNKNOWN', message: 'Provider job ID recorded. The worker will verify it and recover the local migration record.' });
  }

  try {
    await db.$transaction(async tx => {
      const result = await tx.syncSubmission.updateMany({
      where: { id: submission.id, organizationId: auth.org.id, status: { in: ['SUBMITTING', 'UNKNOWN'] } },
      data: {
        status: 'REJECTED',
        errorSummary: 'An administrator verified that no provider job exists for this reservation.',
        lastCheckedAt: new Date(),
      },
    });
      if (!result.count) throw new Error('SYNC_SUBMISSION_NOT_RESOLVABLE');
      await tx.auditEvent.create({
      data: {
        organizationId: auth.org.id,
        userId: auth.user.id,
        action: 'pipeline.sync.submission_manually_cleared',
        resourceType: 'SyncSubmission',
        resourceId: submission.id,
        metadata: { resolution: 'provider_job_not_created' },
      },
      });
    });
  } catch {
    return apiError('SYNC_SUBMISSION_NOT_RESOLVABLE', 'The submission changed while it was being resolved. Refresh its status.', 409);
  }
  return NextResponse.json({ ok: true, status: 'REJECTED', message: 'Reservation cleared. A new sync may be submitted with a new idempotency key.' });
}
