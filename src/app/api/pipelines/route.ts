import { requireOrg, writers } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { DataServiceApiError, engineFor } from '@/lib/data-service/client';
import { buildConfiguredStreams } from '@/lib/data-service/connection-config';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError } from '@/lib/errors/api-error';

const schema = z.object({
  projectId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  description: z.string().max(1000).optional(),
  sourceIntegrationId: z.string().min(1),
  destinationIntegrationId: z.string().min(1),
  schedule: z.object({
    scheduleType: z.enum(['manual', 'cron', 'basic']).default('manual'),
    cronExpression: z.string().optional(),
  }).default({ scheduleType: 'manual' }),
  namespaceDefinition: z.enum(['source', 'destination', 'custom_format']).default('destination'),
  namespaceFormat: z.string().max(200).optional(),
  prefix: z.string().max(64).regex(/^[A-Za-z0-9_-]*$/).optional(),
  nonBreakingSchemaUpdatesBehavior: z.enum(['ignore', 'disable_connection', 'propagate_columns', 'propagate_fully']).default('ignore'),
  dataResidency: z.enum(['auto', 'us', 'eu']).default('auto'),
  configurations: z.object({ streams: z.array(z.record(z.string(), z.unknown())).min(1) }),
}).refine(value => value.namespaceDefinition !== 'custom_format' || Boolean(value.namespaceFormat?.trim()), { message: 'Enter a custom namespace format when using a custom namespace.', path: ['namespaceFormat'] });


export async function GET() {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const pipelines = await db.pipeline.findMany({
    where: { organizationId: auth.org.id },
    include: {
      project: { select: { id: true, name: true } },
      source: true,
      destination: true,
      jobs: { take: 5, orderBy: { createdAt: 'desc' } },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return NextResponse.json({ pipelines: pipelines.map(p => ({ ...p, jobs: p.jobs.map(j => ({ ...j, bytesSynced: j.bytesSynced?.toString() ?? null, rowsSynced: j.rowsSynced?.toString() ?? null })) })) });
}

export async function POST(request: Request) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'A valid pipeline and explicit stream configuration are required.', 400, { issues: parsed.error.flatten(), suggestion: 'Enter a pipeline name of at least two characters and select at least one stream with a supported sync mode.' });
  }

  const values = parsed.data;
  const [project, source, destination] = await Promise.all([
    db.project.findFirst({ where: { id: values.projectId, organizationId: auth.org.id } }),
    db.integration.findFirst({ where: { id: values.sourceIntegrationId, organizationId: auth.org.id, direction: 'SOURCE' }, include: { installation: true } }),
    db.integration.findFirst({ where: { id: values.destinationIntegrationId, organizationId: auth.org.id, direction: 'DESTINATION' }, include: { installation: true } }),
  ]);
  if (!project || !source || !destination) {
    return apiError('RESOURCE_NOT_FOUND', 'Project, source or destination was not found in this workspace.', 404);
  }
  if (source.projectId !== project.id || destination.projectId !== project.id) {
    return apiError('PROJECT_MISMATCH', 'The source and destination must both belong to the selected project.', 400, { suggestion: 'Create or select both integrations under the same ArcticShift project.' });
  }
  if (source.installationId !== destination.installationId || source.installation.workspaceId !== destination.installation.workspaceId) {
    return apiError('INSTALLATION_MISMATCH', 'Source and destination must use the same service installation and external workspace.', 400, { suggestion: 'Create both connectors using the same service installation.' });
  }
  if (source.status === 'FAILED' || destination.status === 'FAILED') {
    return apiError('CONNECTOR_UNAVAILABLE', 'A connector is marked failed. Review it in Integrations before creating a pipeline.', 409);
  }

  let configuredStreams: ReturnType<typeof buildConfiguredStreams>;
  try {
    configuredStreams = buildConfiguredStreams(values.configurations.streams);
  } catch (error) {
    return apiError('INVALID_STREAM_CONFIGURATION', error instanceof Error ? error.message : 'Invalid stream configuration.', 400, { suggestion: 'Select a supported sync mode. Incremental streams may also require a cursor field and primary key.' });
  }

  try {
    const client = await engineFor(auth.org.id, source.installationId);
    const body = {
      name: values.name,
      sourceId: source.externalResourceId,
      destinationId: destination.externalResourceId,
      schedule: values.schedule,
      namespaceDefinition: values.namespaceDefinition,
      ...(values.namespaceDefinition === 'custom_format' && values.namespaceFormat ? { namespaceFormat: values.namespaceFormat } : {}),
      ...(values.prefix ? { prefix: values.prefix } : {}),
      nonBreakingSchemaUpdatesBehavior: values.nonBreakingSchemaUpdatesBehavior,
      configurations: { streams: configuredStreams },
    };
    const external = await client.request<{ connectionId?: string }>('connections', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    if (!external.connectionId) throw new Error('The connected service did not return a connection ID.');

    const pipeline = await db.pipeline.create({
      data: {
        organizationId: auth.org.id,
        projectId: project.id,
        name: values.name,
        description: values.description,
        sourceIntegrationId: source.id,
        destinationIntegrationId: destination.id,
        externalConnectionId: external.connectionId,
        configuration: { ...values.configurations, namespaceDefinition: values.namespaceDefinition, ...(values.namespaceFormat ? { namespaceFormat: values.namespaceFormat } : {}), ...(values.prefix ? { prefix: values.prefix } : {}) } as Prisma.InputJsonValue,
        schedule: values.schedule,
      },
    });
    await db.auditEvent.create({
      data: { organizationId: auth.org.id, userId: auth.user.id, action: 'pipeline.created', resourceType: 'Pipeline', resourceId: pipeline.id },
    });
    return NextResponse.json({ pipeline }, { status: 201 });
  } catch (error) {
    return apiError(
      error instanceof DataServiceApiError ? 'DATA_CONNECTION_CREATE_FAILED' : 'PIPELINE_PERSISTENCE_FAILED',
      error instanceof DataServiceApiError ? 'The connected service rejected the pipeline configuration.' : 'The pipeline could not be saved after the service response.',
      error instanceof DataServiceApiError ? 502 : 500,
      { suggestion: error instanceof DataServiceApiError ? 'Review stream modes, connector compatibility and service workspace permissions.' : 'Check the database connection and server logs using the request ID.' },
    );
  }
}
