import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;

  const integration = await db.integration.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { installation: true },
  });
  if (!integration) return NextResponse.json({ error: { code: 'INTEGRATION_NOT_FOUND', message: 'Integration not found.' } }, { status: 404 });

  const pipelineCount = await db.pipeline.count({
    where: { organizationId: auth.org.id, OR: [{ sourceIntegrationId: id }, { destinationIntegrationId: id }] },
  });
  if (pipelineCount > 0) {
    return NextResponse.json({ error: { code: 'INTEGRATION_IN_USE', message: 'Remove or update pipelines using this connector before deleting it.' } }, { status: 409 });
  }

  try {
    const client = await engineFor(auth.org.id, integration.installationId);
    const resource = integration.direction === 'SOURCE' ? 'sources' : 'destinations';
    await client.request(`${resource}/${encodeURIComponent(integration.externalResourceId)}`, { method: 'DELETE' });
    await db.integration.delete({ where: { id: integration.id } });
    await db.auditEvent.create({
      data: { organizationId: auth.org.id, userId: auth.user.id, action: `integration.${integration.direction.toLowerCase()}.deleted`, resourceType: 'Integration', resourceId: integration.id },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({
      error: { code: 'DATA_RESOURCE_DELETE_FAILED', message: error instanceof Error ? error.message : 'Could not delete the data connector.' },
    }, { status: 502 });
  }
}
