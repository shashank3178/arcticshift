import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const installation = await db.engineInstallation.findFirst({
    where: { id, organizationId: auth.org.id, enabled: true },
  });

  if (!installation) {
    return NextResponse.json({ ok: false, error: 'Installation not found or disabled' }, { status: 404 });
  }
  if (!installation.workspaceId) {
    return NextResponse.json({ ok: false, error: 'Workspace ID is required' }, { status: 400 });
  }

  try {
    const client = await engineFor(auth.org.id, id);
    // Fetch the configured workspace directly. Listing workspaces is paginated
    // and can incorrectly reject a valid workspace outside the first page.
    await client.request(`workspaces/${encodeURIComponent(installation.workspaceId)}`);

    const checkedAt = new Date();
    await db.engineInstallation.updateMany({
      where: { id, organizationId: auth.org.id },
      data: { lastHealthCheck: checkedAt, lastSuccessAt: checkedAt },
    });

    return NextResponse.json({
      ok: true,
      workspaceVerified: true,
      workspaceCount: 1,
      checkedAt: checkedAt.toISOString(),
    });
  } catch (error) {
    await db.engineInstallation.updateMany({
      where: { id, organizationId: auth.org.id },
      data: { lastHealthCheck: new Date() },
    });
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : 'Connectivity check failed',
    }, { status: 502 });
  }
}
