import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const { id } = await params;
  const job = await db.jobRun.findFirst({
    where: { id, organizationId: auth.org.id },
    select: { id: true },
  });
  if (!job) return NextResponse.json({ error: { code: 'JOB_NOT_FOUND', message: 'Job not found.' } }, { status: 404 });

  const url = new URL(request.url);
  const metricKey = url.searchParams.get('metricKey');
  const fromValue = url.searchParams.get('from');
  const toValue = url.searchParams.get('to');
  const takeValue = Number(url.searchParams.get('limit') ?? 250);
  const take = Number.isFinite(takeValue) ? Math.min(1000, Math.max(1, Math.floor(takeValue))) : 250;
  const from = fromValue ? new Date(fromValue) : undefined;
  const to = toValue ? new Date(toValue) : undefined;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    return NextResponse.json({ error: { code: 'INVALID_TIME_RANGE', message: 'Provide valid ISO timestamps for from and to.' } }, { status: 400 });
  }

  const observations = await db.metricObservation.findMany({
    where: {
      organizationId: auth.org.id,
      jobId: job.id,
      ...(metricKey ? { metricKey } : {}),
      observedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) },
    },
    orderBy: { observedAt: 'desc' },
    take,
    select: {
      id: true, metricKey: true, numericValue: true, textValue: true, unit: true,
      sourceKind: true, quality: true, observedAt: true, ingestedAt: true,
      calculationVersion: true, dimensions: true,
    },
  });

  const [attempts, streamMetrics] = await Promise.all([
    db.jobAttempt.findMany({
      where: { jobId: job.id, observedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
      orderBy: [{ attemptNumber: 'asc' }, { observedAt: 'desc' }],
      take,
    }),
    db.streamMetricObservation.findMany({
      where: {
        jobId: job.id,
        ...(metricKey ? { metricKey } : {}),
        observedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) },
      },
      orderBy: { observedAt: 'desc' },
      take,
    }),
  ]);

  return NextResponse.json({
    observations: observations.reverse().map(item => ({
      ...item,
      numericValue: item.numericValue?.toString() ?? null,
      observedAt: item.observedAt.toISOString(),
      ingestedAt: item.ingestedAt.toISOString(),
    })),
    attempts: attempts.map(item => ({
      ...item,
      bytesSynced: item.bytesSynced?.toString() ?? null,
      rowsSynced: item.rowsSynced?.toString() ?? null,
      observedAt: item.observedAt.toISOString(),
      startedAt: item.startedAt?.toISOString() ?? null,
      finishedAt: item.finishedAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    })),
    streamMetrics: streamMetrics.reverse().map(item => ({
      ...item,
      numericValue: item.numericValue?.toString() ?? null,
      observedAt: item.observedAt.toISOString(),
      createdAt: item.createdAt.toISOString(),
    })),
    count: observations.length,
    limit: take,
  }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
