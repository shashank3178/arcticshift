import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;

  const params = new URL(request.url).searchParams;
  const installationId = params.get('installationId');
  const workspaceId = params.get('workspaceId');
  if (!installationId || !workspaceId) {
    return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'installationId and workspaceId are required.' } }, { status: 400 });
  }

  const installation = await db.engineInstallation.findFirst({
    where: { id: installationId, organizationId: auth.org.id, enabled: true },
    select: { id: true, workspaceId: true },
  });
  if (!installation) {
    return NextResponse.json({ error: { code: 'INSTALLATION_NOT_FOUND', message: 'the connected service installation not found.' } }, { status: 404 });
  }
  if (installation.workspaceId !== workspaceId) {
    return NextResponse.json({ error: { code: 'WORKSPACE_MISMATCH', message: 'The requested workspace does not match this installation.' } }, { status: 403 });
  }

  try {
    const client = await engineFor(auth.org.id, installation.id);
    const workspacePath = `workspaces/${encodeURIComponent(workspaceId)}/definitions`;
    const listWorkspaceResources = async (resource: 'sources' | 'destinations') => {
      const rows: unknown[] = [];
      for (let offset = 0; offset < 2_000; offset += 100) {
        const query = new URLSearchParams({ workspaceIds: workspaceId, limit: '100', offset: String(offset) });
        const page = await client.request<unknown>(`${resource}?${query}`);
        const pageRows = Array.isArray(page) ? page : Array.isArray((page as { data?: unknown[] })?.data) ? (page as { data: unknown[] }).data : [];
        rows.push(...pageRows);
        if (pageRows.length < 100) break;
      }
      return rows;
    };
    const [sources, destinations, sourceDefinitions, destinationDefinitions] = await Promise.all([
      listWorkspaceResources('sources'),
      listWorkspaceResources('destinations'),
      client.request(`${workspacePath}/sources`),
      client.request(`${workspacePath}/destinations`),
    ]);
    return NextResponse.json({ sources, destinations, sourceDefinitions, destinationDefinitions, workspaceId, origin: 'live' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'the connected service catalog request failed.';
    return NextResponse.json({ error: { code: 'DATA_CATALOG_FAILED', message } }, { status: 502 });
  }
}
