import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError } from '@/lib/errors/api-error';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  type: z.enum(['REPEATED_FAILURES', 'NO_SUCCESS', 'LONG_RUNNING', 'STALE_TELEMETRY', 'THROUGHPUT_REGRESSION']),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).default('WARNING'),
  pipelineId: z.string().min(1).nullable().optional(),
  threshold: z.number().int().min(1).max(100).default(3),
  windowMinutes: z.number().int().min(5).max(10080).default(60),
  enabled: z.boolean().default(true),
});

export async function GET() {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const rules = await db.alertRule.findMany({
    where: { organizationId: auth.org.id },
    include: { pipeline: { select: { id: true, name: true } }, _count: { select: { incidents: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({ rules });
}

export async function POST(request: Request) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError('VALIDATION_ERROR', 'Provide a valid alert rule.', 400, { issues: parsed.error.flatten() });
  const values = parsed.data;
  if (values.pipelineId) {
    const pipeline = await db.pipeline.findFirst({ where: { id: values.pipelineId, organizationId: auth.org.id }, select: { id: true } });
    if (!pipeline) return apiError('PIPELINE_NOT_FOUND', 'The pipeline was not found in this workspace.', 404);
  }
  const rule = await db.alertRule.create({
    data: {
      organizationId: auth.org.id, createdById: auth.user.id,
      name: values.name, type: values.type, severity: values.severity,
      pipelineId: values.pipelineId ?? null, threshold: values.threshold,
      windowMinutes: values.windowMinutes, enabled: values.enabled,
    },
  });
  await db.auditEvent.create({
    data: { organizationId: auth.org.id, userId: auth.user.id, action: 'alert.rule.created', resourceType: 'AlertRule', resourceId: rule.id },
  });
  return NextResponse.json({ rule }, { status: 201 });
}
