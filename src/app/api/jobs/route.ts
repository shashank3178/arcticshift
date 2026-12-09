import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';

export async function GET() {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const jobs = await db.jobRun.findMany({
    where: { organizationId: auth.org.id },
    include: { pipeline: { select: { id: true, name: true, project: { select: { id: true, name: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return NextResponse.json({ jobs: jobs.map(job => ({ ...job, bytesSynced: job.bytesSynced?.toString() ?? null, rowsSynced: job.rowsSynced?.toString() ?? null })) });
}
