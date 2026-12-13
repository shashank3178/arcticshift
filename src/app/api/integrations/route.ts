import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { resourceSchema } from '@/lib/validation';
import { NextResponse } from 'next/server';
import { apiError } from '@/lib/errors/api-error';

export async function GET() {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const integrations = await db.integration.findMany({
    where: { organizationId: auth.org.id },
    include: {
      project: { select: { id: true, name: true } },
      installation: { select: { id: true, name: true, workspaceId: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({ integrations });
}

export async function POST(request: Request) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const parsed = resourceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid connector configuration.', 400, { issues: parsed.error.flatten(), suggestion: 'Review the field-level validation details and correct the highlighted values.' });
  }

  const values = parsed.data;
  if (!values.definitionId && !values.connectorType) {
    return apiError('CONNECTOR_TYPE_REQUIRED', 'Select a supported connector type.', 400, { suggestion: 'Choose a database, warehouse or cloud storage connector from the curated list.' });
  }

  const [project, installation] = await Promise.all([
    db.project.findFirst({ where: { id: values.projectId, organizationId: auth.org.id } }),
    db.engineInstallation.findFirst({ where: { id: values.installationId, organizationId: auth.org.id, enabled: true } }),
  ]);
  if (!project || !installation) {
    return apiError('RESOURCE_NOT_FOUND', 'Project or service installation not found in this workspace.', 404);
  }
  if (!installation.workspaceId) {
    return apiError('WORKSPACE_REQUIRED', 'Configure an external workspace ID on this installation first.', 400, { suggestion: 'Open Connections, add the correct service workspace ID, then retry connector creation.' });
  }

  const direction = request.headers.get('x-arctic-direction') === 'DESTINATION' ? 'DESTINATION' : 'SOURCE';
  try {
    const client = await engineFor(auth.org.id, installation.id);
    const body = {
      name: values.name,
      workspaceId: installation.workspaceId,
      ...(values.definitionId ? { definitionId: values.definitionId } : {}),
      configuration: {
        ...values.configuration,
        ...(!values.definitionId ? { [direction === 'SOURCE' ? 'sourceType' : 'destinationType']: values.connectorType } : {}),
      },
    };
    const external = await client.request<Record<string, unknown>>(direction === 'SOURCE' ? 'sources' : 'destinations', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const externalResourceId = String(external[direction === 'SOURCE' ? 'sourceId' : 'destinationId'] ?? '');
    if (!externalResourceId) throw new Error('the connected service did not return a connector ID.');

    const integration = await db.integration.create({
      data: {
        organizationId: auth.org.id,
        projectId: project.id,
        installationId: installation.id,
        name: values.name,
        connectorType: values.connectorType ?? 'custom',
        connectorDefinitionId: values.definitionId,
        direction,
        externalResourceId,
        // Creation means the connected service accepted the resource, not that its database connection was tested.
        status: 'UNKNOWN',
      },
    });
    await db.auditEvent.create({
      data: {
        organizationId: auth.org.id,
        userId: auth.user.id,
        action: `integration.${direction.toLowerCase()}.created`,
        resourceType: 'Integration',
        resourceId: integration.id,
      },
    });
    return NextResponse.json({ integration }, { status: 201 });
  } catch (error) {
    return apiError('DATA_RESOURCE_CREATE_FAILED', 'The connected service could not create this connector.', 502, { suggestion: 'Verify the connector-specific JSON, credentials, network access and installation workspace. Check the request ID when reviewing server logs.' });
  }
}
