import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const { id } = await params;

  const submission = await db.syncSubmission.findFirst({
    where: { id, organizationId: auth.org.id },
    select: {
      id: true,
      pipelineId: true,
      requestKey: true,
      status: true,
      kind: true,
      externalJobId: true,
      externalJobIdVerified: true,
      errorSummary: true,
      lastCheckedAt: true,
      acceptedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!submission) return apiError('SYNC_SUBMISSION_NOT_FOUND', 'The sync submission was not found in this workspace.', 404);

  const job = submission.status === 'ACCEPTED'
    ? await db.jobRun.findFirst({
        where: { organizationId: auth.org.id, requestKey: submission.requestKey },
        select: { id: true, status: true, externalJobId: true },
      })
    : null;

  return NextResponse.json({ submission, job }, { headers: { 'cache-control': 'no-store' } });
}
