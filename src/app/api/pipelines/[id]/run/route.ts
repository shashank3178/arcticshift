import { randomUUID } from 'node:crypto';
import { requireOrg, writers } from '@/lib/auth';
import { apiError } from '@/lib/errors/api-error';
import { submitPipelineSync, SyncSubmissionError } from '@/lib/migrations/submit-sync';
import { NextResponse } from 'next/server';
import { z } from 'zod';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const requestKey = request.headers.get('idempotency-key') ?? randomUUID();
  if (!z.string().uuid().safeParse(requestKey).success) {
    return apiError('INVALID_IDEMPOTENCY_KEY', 'Provide a valid UUID idempotency key.', 400);
  }

  try {
    const result = await submitPipelineSync({
      organizationId: auth.org.id,
      userId: auth.user.id,
      pipelineId: id,
      requestKey,
      kind: 'RUN',
    });
    return NextResponse.json(result, { status: result.reused ? 200 : 201 });
  } catch (error) {
    if (error instanceof SyncSubmissionError) {
      return apiError(error.code, error.message, error.httpStatus, {
        suggestion: error.code.includes('UNRESOLVED') || error.code.includes('UNKNOWN') || error.code.includes('RECOVERY')
          ? 'Do not submit another sync yet. Check the submission status and allow the reconciliation worker to inspect provider jobs.'
          : 'Review the pipeline and provider connection details before trying again.',
        issues: error.details,
      });
    }
    return apiError('DATA_SYNC_START_FAILED', 'The connected service could not start this sync.', 502, {
      suggestion: 'Check installation health. If the provider request may have timed out, inspect the recorded submission before attempting another run.',
    });
  }
}
