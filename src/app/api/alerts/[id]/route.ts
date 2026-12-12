import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const schema = z.object({ status: z.enum(['ACKNOWLEDGED', 'RESOLVED', 'OPEN']) });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError('VALIDATION_ERROR', 'Provide a valid alert status.', 400);
  const incident = await db.alertIncident.findFirst({ where: { id, organizationId: auth.org.id }, select: { id: true, status: true } });
  if (!incident) return apiError('ALERT_NOT_FOUND', 'The alert was not found in this workspace.', 404);
  const status = parsed.data.status;
  const updated = await db.alertIncident.update({
    where: { id: incident.id },
    data: {
      status,
      acknowledgedAt: status === 'ACKNOWLEDGED' ? new Date() : status === 'OPEN' ? null : incident.status === 'ACKNOWLEDGED' ? new Date() : undefined,
      resolvedAt: status === 'RESOLVED' ? new Date() : status === 'OPEN' ? null : undefined,
    },
  });
  await db.auditEvent.create({
    data: { organizationId: auth.org.id, userId: auth.user.id, action: `alert.incident.${status.toLowerCase()}`, resourceType: 'AlertIncident', resourceId: id },
  });
  return NextResponse.json({ incident: updated });
}
