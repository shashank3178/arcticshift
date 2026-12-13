import { requireOrg, writers, admins } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { buildConfiguredStreams } from '@/lib/data-service/connection-config';
import { NextResponse } from 'next/server';
import { z } from 'zod';

type Context = { params: Promise<{ id: string }> };
function normalizeExistingStreams(value: unknown) {
  if (!Array.isArray(value)) return null;
  const streams = value.flatMap((entry: any) => {
    const stream = entry?.stream && typeof entry.stream === 'object' ? entry.stream : entry;
    const config = entry?.config && typeof entry.config === 'object' ? entry.config : entry;
    const name = String(stream?.name ?? entry?.name ?? '').trim();
    if (!name || config?.selected === false) return [];
    let syncMode = String(config?.syncMode ?? entry?.syncMode ?? '');
    if (syncMode === 'full_refresh' || syncMode === 'incremental') {
      const destinationMode = String(config?.destinationSyncMode ?? entry?.destinationSyncMode ?? 'append');
      syncMode = syncMode === 'full_refresh' ? (destinationMode.includes('dedup') ? 'full_refresh_overwrite_deduped' : 'full_refresh_' + destinationMode) : destinationMode.includes('dedup') ? 'incremental_deduped_history' : 'incremental_append';
    }
    return [{
      name,
      ...(stream?.namespace ?? entry?.namespace ? { namespace: stream?.namespace ?? entry?.namespace } : {}),
      ...(syncMode ? { syncMode } : {}),
      ...(Array.isArray(config?.cursorField) ? { cursorField: config.cursorField } : {}),
      ...(Array.isArray(config?.primaryKey) ? { primaryKey: config.primaryKey } : {}),
      ...(config?.sourceDefinedCursorField === true ? { sourceDefinedCursorField: true } : {}),
    }];
  });
  return streams.length ? { streams } : null;
}
const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  configurations: z.object({ streams: z.array(z.record(z.string(), z.unknown())).min(1) }).optional(),
  schedule: z.object({ scheduleType: z.enum(['manual', 'cron', 'basic']), cronExpression: z.string().optional() }).optional(),
  namespaceDefinition: z.enum(['source', 'destination', 'custom_format']).optional(),
  namespaceFormat: z.string().max(200).optional(),
  prefix: z.string().max(64).regex(/^[A-Za-z0-9_-]*$/).optional(),
}).refine(value => value.name !== undefined || value.configurations !== undefined || value.schedule !== undefined || value.namespaceDefinition !== undefined || value.namespaceFormat !== undefined || value.prefix !== undefined).refine(value => value.namespaceDefinition !== 'custom_format' || Boolean(value.namespaceFormat?.trim()), { message: 'Enter a custom namespace format when using a custom namespace.', path: ['namespaceFormat'] });

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const { id } = await params;
  const pipeline = await db.pipeline.findFirst({
    where: { id, organizationId: auth.org.id },
    include: {
      project: { select: { id: true, name: true } },
      source: { select: { id: true, name: true, connectorType: true, installationId: true } },
      destination: { select: { id: true, name: true, connectorType: true, installationId: true } },
    },
  });
  if (!pipeline) return NextResponse.json({ error: { message: 'Pipeline not found in this workspace.' } }, { status: 404 });
  let configuration = pipeline.configuration;
  let configurationWarning: string | null = null;
  if (!configuration) {
    try {
      const client = await engineFor(auth.org.id, pipeline.source.installationId);
      const remote = await client.request<Record<string, any>>(`connections/${encodeURIComponent(pipeline.externalConnectionId)}`);
      configuration = normalizeExistingStreams(remote.configurations?.streams) as typeof configuration;
      if (!configuration) configurationWarning = 'The current stream selection could not be restored. Review the discovered streams carefully before saving.';
    } catch {
      configurationWarning = 'The connected service could not return the saved stream selection. Review the discovered streams carefully before saving.';
    }
  }
  return NextResponse.json({ pipeline: { ...pipeline, configuration, configurationWarning } });
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: 'Provide a valid pipeline name, stream configuration or schedule.' } }, { status: 400 });
  const pipeline = await db.pipeline.findFirst({ where: { id, organizationId: auth.org.id }, include: { source: { select: { installationId: true } } } });
  if (!pipeline) return NextResponse.json({ error: { message: 'Pipeline not found in this workspace.' } }, { status: 404 });
  let streams: ReturnType<typeof buildConfiguredStreams> | undefined;
  try {
    if (parsed.data.configurations) streams = buildConfiguredStreams(parsed.data.configurations.streams);
  } catch (error) {
    return NextResponse.json({ error: { message: error instanceof Error ? error.message : 'The selected stream configuration is invalid.' } }, { status: 400 });
  }
  try {
    const client = await engineFor(auth.org.id, pipeline.source.installationId);
    const body = {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(streams ? { configurations: { streams } } : {}),
      ...(parsed.data.schedule ? { schedule: parsed.data.schedule } : {}),
      ...(parsed.data.namespaceDefinition ? { namespaceDefinition: parsed.data.namespaceDefinition } : {}),
      ...(parsed.data.namespaceFormat !== undefined ? { namespaceFormat: parsed.data.namespaceFormat } : {}),
      ...(parsed.data.prefix !== undefined ? { prefix: parsed.data.prefix } : {}),
    };
    await client.request(`connections/${encodeURIComponent(pipeline.externalConnectionId)}`, { method: 'PATCH', body: JSON.stringify(body) });
    const updated = await db.pipeline.update({
      where: { id },
      data: {
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.schedule ? { schedule: parsed.data.schedule } : {}),
        ...((parsed.data.configurations || parsed.data.namespaceDefinition || parsed.data.namespaceFormat !== undefined || parsed.data.prefix !== undefined) ? { configuration: { ...((pipeline.configuration && typeof pipeline.configuration === 'object' && !Array.isArray(pipeline.configuration)) ? pipeline.configuration as Record<string, unknown> : {}), ...(parsed.data.configurations ?? {}), ...(parsed.data.namespaceDefinition ? { namespaceDefinition: parsed.data.namespaceDefinition } : {}), ...(parsed.data.namespaceFormat !== undefined ? { namespaceFormat: parsed.data.namespaceFormat } : {}), ...(parsed.data.prefix !== undefined ? { prefix: parsed.data.prefix } : {}) } as Prisma.InputJsonValue } : {}),
      },
    });
    await db.auditEvent.create({ data: { organizationId: auth.org.id, userId: auth.user.id, action: streams ? 'pipeline.configuration.updated' : 'pipeline.updated', resourceType: 'Pipeline', resourceId: id } });
    return NextResponse.json({ pipeline: updated });
  } catch (error) {
    return NextResponse.json({ error: { message: error instanceof Error ? error.message : 'Could not update the pipeline. The saved configuration was kept.' } }, { status: 502 });
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireOrg(admins);
  if (auth.error) return auth.error;
  const { id } = await params;
  const pipeline = await db.pipeline.findFirst({ where: { id, organizationId: auth.org.id }, include: { source: { select: { installationId: true } } } });
  if (!pipeline) return NextResponse.json({ error: { message: 'Pipeline not found in this workspace.' } }, { status: 404 });
  try {
    const client = await engineFor(auth.org.id, pipeline.source.installationId);
    await client.request(`connections/${encodeURIComponent(pipeline.externalConnectionId)}`, { method: 'DELETE' });
    await db.pipeline.delete({ where: { id } });
    await db.auditEvent.create({ data: { organizationId: auth.org.id, userId: auth.user.id, action: 'pipeline.deleted', resourceType: 'Pipeline', resourceId: id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return NextResponse.json({ error: { message: error instanceof Error ? error.message : 'Could not delete the remote connection. The local pipeline was kept.' } }, { status: 502 });
  }
}
