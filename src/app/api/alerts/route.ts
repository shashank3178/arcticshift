import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const url = new URL(request.url);
  const status = url.searchParams.get('status');
  const incidents = await db.alertIncident.findMany({
    where: {
      organizationId: auth.org.id,
      ...(status && ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'].includes(status) ? { status: status as 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' } : {}),
    },
    include: {
      pipeline: { select: { id: true, name: true } },
      job: { select: { id: true, status: true, createdAt: true } },
      rule: { select: { id: true, name: true, type: true } },
    },
    orderBy: [{ status: 'asc' }, { lastSeenAt: 'desc' }],
    take: 200,
  });
  const counts = await db.alertIncident.groupBy({
    by: ['status'], where: { organizationId: auth.org.id }, _count: { _all: true },
  });
  return NextResponse.json({ incidents, counts });
}
