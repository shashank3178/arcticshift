import { randomUUID } from 'node:crypto';
import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError } from '@/lib/errors/api-error';
import { submitPipelineSync, SyncSubmissionError } from '@/lib/migrations/submit-sync';
import { NextResponse } from 'next/server';
import { z } from 'zod';

export const runtime = 'nodejs';
export const maxDuration = 60;

const requestSchema = z.object({
  idempotencyKey: z.string().uuid().optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const body = request.headers.get('content-length') === '0' ? {} : await request.json().catch(() => ({}));
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('INVALID_RETRY_REQUEST', 'The retry request is invalid.', 400, { issues: parsed.error.flatten() });
  }
  const headerKey = request.headers.get('idempotency-key');
  const requestKey = parsed.data.idempotencyKey ?? headerKey ?? randomUUID();
  if (!z.string().uuid().safeParse(requestKey).success) {
    return apiError('INVALID_IDEMPOTENCY_KEY', 'Provide a valid UUID idempotency key.', 400);
  }

  try {
    const original = await db.jobRun.findFirst({
      where: { id, organizationId: auth.org.id },
      select: { pipelineId: true },
    });
    if (!original) return apiError('JOB_NOT_FOUND', 'The migration run was not found in this workspace.', 404);

    const result = await submitPipelineSync({
      organizationId: auth.org.id,
      userId: auth.user.id,
      pipelineId: original.pipelineId,
      requestKey,
      kind: 'RETRY',
      retryOfJobId: id,
    });
    return NextResponse.json(result, { status: result.reused ? 200 : 201 });
  } catch (error) {
    if (error instanceof SyncSubmissionError) {
      return apiError(error.code, error.message, error.httpStatus, {
        suggestion: error.code.includes('UNRESOLVED') || error.code.includes('UNKNOWN') || error.code.includes('RECOVERY')
          ? 'Do not retry again yet. Check the submission status and allow the reconciliation worker to inspect provider jobs.'
          : 'Review the failed migration and provider connection before retrying.',
        issues: error.details,
      });
    }
    return apiError('DATA_SYNC_RETRY_FAILED', 'The connected service could not start a retry sync.', 502, {
      suggestion: 'If the provider request may have timed out, inspect the recorded submission before attempting another retry.',
    });
  }
}
