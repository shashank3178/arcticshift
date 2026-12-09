import { requireOrg } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { DataServiceApiError } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';

export const maxDuration = 150;

export async function GET(req: Request) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const sourceId = url.searchParams.get('sourceIntegrationId');
  const destinationId = url.searchParams.get('destinationIntegrationId');
  const forceRefresh = url.searchParams.get('refresh') === 'true';

  if (!sourceId || !destinationId) {
    return NextResponse.json({ error: { message: 'Source and destination are required.' } }, { status: 400 });
  }

  const [source, destination] = await Promise.all([
    db.integration.findFirst({
      where: { id: sourceId, organizationId: auth.org.id, direction: 'SOURCE' },
      include: { installation: true },
    }),
    db.integration.findFirst({
      where: { id: destinationId, organizationId: auth.org.id, direction: 'DESTINATION' },
    }),
  ]);

  if (!source || !destination || source.installationId !== destination.installationId) {
    return NextResponse.json({ error: { message: 'Choose source and destination resources from the same installation.' } }, { status: 400 });
  }
  if (source.projectId !== destination.projectId) {
    return NextResponse.json({ error: { message: 'Source and destination must belong to the same project.' } }, { status: 400 });
  }
  if (!source.installation.workspaceId) {
    return NextResponse.json({ error: { message: 'The the connected service installation needs a workspace ID.' } }, { status: 400 });
  }

  try {
    const client = await engineFor(auth.org.id, source.installationId);
    const query = new URLSearchParams({
      sourceId: source.externalResourceId,
      destinationId: destination.externalResourceId,
    });
    // the connected service caches stream properties by default. Only bypass that cache when
    // the user explicitly asks to refresh the schema.
    if (forceRefresh) query.set('ignoreCache', 'true');

    const streams = await client.request<Record<string, unknown>>(
      `streams?${query.toString()}`,
      { signal: AbortSignal.timeout(120_000) },
    );
    return NextResponse.json({ streams, origin: forceRefresh ? 'live-refresh' : 'service-cache' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Stream discovery failed.';
    const status = error instanceof DataServiceApiError ? error.status : 504;
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return NextResponse.json({
      error: {
        code: timedOut ? 'DATA_DISCOVERY_TIMEOUT' : 'DATA_DISCOVERY_FAILED',
        message: timedOut
          ? 'the connected service is still discovering the source schema. Retry in a moment; the request was allowed up to 120 seconds.'
          : message,
      },
    }, { status: timedOut ? 504 : 502 });
  }
}
