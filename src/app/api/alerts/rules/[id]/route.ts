import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const schema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).optional(),
  pipelineId: z.string().min(1).nullable().optional(),
  threshold: z.number().int().min(1).max(100).optional(),
  windowMinutes: z.number().int().min(5).max(10080).optional(),
  enabled: z.boolean().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !Object.keys(parsed.data ?? {}).length) return apiError('VALIDATION_ERROR', 'Provide at least one valid alert rule field.', 400);
  if (parsed.data.pipelineId) {
    const pipeline = await db.pipeline.findFirst({ where: { id: parsed.data.pipelineId, organizationId: auth.org.id }, select: { id: true } });
    if (!pipeline) return apiError('PIPELINE_NOT_FOUND', 'The pipeline was not found in this workspace.', 404);
  }
  const updated = await db.alertRule.updateMany({
    where: { id, organizationId: auth.org.id },
    data: parsed.data,
  });
  if (!updated.count) return apiError('ALERT_RULE_NOT_FOUND', 'The alert rule was not found in this workspace.', 404);
  const rule = await db.alertRule.findFirst({ where: { id, organizationId: auth.org.id } });
  await db.auditEvent.create({
    data: { organizationId: auth.org.id, userId: auth.user.id, action: 'alert.rule.updated', resourceType: 'AlertRule', resourceId: id },
  });
  return NextResponse.json({ rule });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const deleted = await db.alertRule.deleteMany({ where: { id, organizationId: auth.org.id } });
  if (!deleted.count) return apiError('ALERT_RULE_NOT_FOUND', 'The alert rule was not found in this workspace.', 404);
  await db.auditEvent.create({
    data: { organizationId: auth.org.id, userId: auth.user.id, action: 'alert.rule.deleted', resourceType: 'AlertRule', resourceId: id },
  });
  return NextResponse.json({ ok: true });
}
