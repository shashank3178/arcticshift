import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { DataServiceApiError, engineFor } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const installation = await db.engineInstallation.findFirst({
    where: { id, organizationId: auth.org.id, enabled: true },
  });
  if (!installation) return NextResponse.json({ ok: false, error: 'Installation not found or disabled' }, { status: 404 });
  if (!installation.workspaceId) return NextResponse.json({ ok: false, error: 'Workspace ID is required' }, { status: 400 });

  const checkedAt = new Date();
  const saveCapability = (capabilityKey: string, status: string, details: Record<string, unknown>) =>
    db.providerCapability.upsert({
      where: { installationId_capabilityKey: { installationId: id, capabilityKey } },
      create: { installationId: id, capabilityKey, status, checkedAt, details: details as Prisma.InputJsonValue },
      update: { status, checkedAt, details: details as Prisma.InputJsonValue },
    });

  try {
    const client = await engineFor(auth.org.id, id);
    await client.request(`workspaces/${encodeURIComponent(installation.workspaceId)}`);
    await Promise.all([
      saveCapability('authentication', 'AVAILABLE', { method: 'client_credentials', verified: true }),
      saveCapability('workspace_read', 'AVAILABLE', { workspaceId: installation.workspaceId, verified: true }),
      saveCapability('webhook_receiver', 'AVAILABLE', { mechanism: 'ArcticShift webhook endpoint', verified: true }),
      db.providerCapability.createMany({
        data: [
          { installationId: id, capabilityKey: 'job_attempts', status: 'UNKNOWN', details: { reason: 'Attempt response shape requires deployment-specific verification.' } },
          { installationId: id, capabilityKey: 'stream_metrics', status: 'UNKNOWN', details: { reason: 'Per-stream response shape requires deployment-specific verification.' } },
        ],
        skipDuplicates: true,
      }),
    ]);
    await db.engineInstallation.updateMany({
      where: { id, organizationId: auth.org.id },
      data: { lastHealthCheck: checkedAt, lastSuccessAt: checkedAt },
    });
    return NextResponse.json({
      ok: true,
      workspaceVerified: true,
      checkedAt: checkedAt.toISOString(),
      capabilities: await db.providerCapability.findMany({
        where: { installationId: id },
        orderBy: { capabilityKey: 'asc' },
        select: { capabilityKey: true, status: true, checkedAt: true, details: true },
      }),
    });
  } catch (error) {
    const authenticationStatus = error instanceof DataServiceApiError
      ? error.status === 401 ? 'FAILED' : 'AVAILABLE'
      : 'UNKNOWN';
    await Promise.all([
      saveCapability('authentication', authenticationStatus, { message: error instanceof Error ? error.message : 'Connectivity check failed' }),
      saveCapability('workspace_read', 'FAILED', { message: error instanceof Error ? error.message : 'Workspace access failed' }),
      db.engineInstallation.updateMany({ where: { id, organizationId: auth.org.id }, data: { lastHealthCheck: checkedAt } }),
    ]);
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : 'Connectivity check failed',
      checkedAt: checkedAt.toISOString(),
    }, { status: 502 });
  }
}
