import { NextResponse } from 'next/server';

export function apiError(
  code: string,
  message: string,
  status: number,
  options: { suggestion?: string; issues?: unknown; requestId?: string } = {},
) {
  const requestId = options.requestId ?? crypto.randomUUID();
  return NextResponse.json({
    error: {
      code,
      message,
      ...(options.suggestion ? { suggestion: options.suggestion } : {}),
      ...(options.issues ? { issues: options.issues } : {}),
      requestId,
    },
  }, { status, headers: { 'cache-control': 'no-store', 'x-request-id': requestId } });
}
