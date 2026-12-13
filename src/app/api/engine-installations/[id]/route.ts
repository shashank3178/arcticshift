import { requireOrg, admins } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(admins);
  if (auth.error) return auth.error;
  const { id } = await params;

  const installation = await db.engineInstallation.findFirst({
    where: { id, organizationId: auth.org.id },
    select: { id: true, name: true },
  });
  if (!installation) return NextResponse.json({ error: { code: 'INSTALLATION_NOT_FOUND', message: 'Installation not found.' } }, { status: 404 });

  const resourceCount = await db.integration.count({ where: { installationId: id, organizationId: auth.org.id } });
  if (resourceCount > 0) {
    return NextResponse.json({ error: { code: 'INSTALLATION_IN_USE', message: 'Delete its source and destination integrations before removing this installation.' } }, { status: 409 });
  }

  await db.engineInstallation.delete({ where: { id } });
  await db.auditEvent.create({
    data: { organizationId: auth.org.id, userId: auth.user.id, action: 'data-service.installation.deleted', resourceType: 'EngineInstallation', resourceId: id },
  });
  return NextResponse.json({ success: true });
}
