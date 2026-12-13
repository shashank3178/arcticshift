import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { installationSchema } from '@/lib/validation';
import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';

function normalizeBaseUrl(value: string) {
  const url = new URL(value.trim().replace(/\/+$/, ''));
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('HTTPS is required for self-managed installations outside localhost.');
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (path.endsWith('/api/public/v1')) return url.toString().replace(/\/+$/, '');
  if (path === '' || path === '/') return url.origin + '/api/public/v1';
  throw new Error('Use the API base URL ending in /api/public/v1, or provide the service console origin.');
}

export async function GET() {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const installations = await db.engineInstallation.findMany({
    where: { organizationId: auth.org.id },
    select: {
      id: true, name: true, deploymentType: true, baseUrl: true, workspaceId: true,
      enabled: true, lastHealthCheck: true, lastSuccessAt: true, createdAt: true,
      capabilities: { select: { capabilityKey: true, status: true, checkedAt: true, details: true } },
    },
  });
  return NextResponse.json({ installations });
}

export async function POST(req: Request) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const parsed = installationSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: 'Invalid installation', issues: parsed.error.flatten() } }, { status: 400 });
  if (!parsed.data.workspaceId) return NextResponse.json({ error: { message: 'Workspace ID is required for connector discovery and migration' } }, { status: 400 });

  let baseUrl = 'https://api.airbyte.com/v1';
  try {
    if (parsed.data.deploymentType === 'SELF_MANAGED') baseUrl = normalizeBaseUrl(parsed.data.baseUrl);
  } catch (error) {
    return NextResponse.json({ error: { message: error instanceof Error ? error.message : 'Invalid API base URL' } }, { status: 400 });
  }

  const duplicate = await db.engineInstallation.findFirst({
    where: { organizationId: auth.org.id, enabled: true, OR: [{ name: parsed.data.name }, { baseUrl, workspaceId: parsed.data.workspaceId }] },
    select: { id: true },
  });
  if (duplicate) return NextResponse.json({ error: { code: 'DUPLICATE_INSTALLATION', message: 'An installation with this name or workspace is already configured.' } }, { status: 409 });

  try {
    const webhookSecret = randomBytes(32).toString('hex');
    const installation = await db.$transaction(async tx => {
      const created = await tx.engineInstallation.create({
        data: {
          organizationId: auth.org.id,
          name: parsed.data.name,
          deploymentType: parsed.data.deploymentType,
          baseUrl,
          workspaceId: parsed.data.workspaceId,
          encryptedClientId: encrypt(parsed.data.clientId),
          encryptedClientSecret: encrypt(parsed.data.clientSecret),
          encryptedWebhookSecret: encrypt(webhookSecret),
        },
      });
      await tx.providerCapability.createMany({
        data: [
          { installationId: created.id, capabilityKey: 'webhook_receiver', status: 'AVAILABLE', details: { mechanism: 'ArcticShift authenticated webhook endpoint' } },
          { installationId: created.id, capabilityKey: 'job_detail_read', status: 'UNKNOWN', details: { reason: 'Requires a verified provider job endpoint; not inferred from deployment type.' } },
          { installationId: created.id, capabilityKey: 'job_attempts', status: 'UNKNOWN', details: { reason: 'Attempt payload support has not been verified against this deployment.' } },
          { installationId: created.id, capabilityKey: 'stream_metrics', status: 'UNKNOWN', details: { reason: 'Per-stream metric payload support has not been verified against this deployment.' } },
          { installationId: created.id, capabilityKey: 'otel_metrics', status: 'UNKNOWN', details: { reason: 'Edition and telemetry endpoint have not been verified.' } },
        ],
      });
      await tx.auditEvent.create({
        data: { organizationId: auth.org.id, userId: auth.user.id, action: 'engine.installation.created', resourceType: 'EngineInstallation', resourceId: created.id },
      });
      return created;
    });

    const webhookUrl = new URL('/api/webhooks/airbyte/' + installation.id, process.env.APP_BASE_URL || req.url);
    webhookUrl.searchParams.set('token', webhookSecret);
    return NextResponse.json({
      installation: { id: installation.id, name: installation.name, baseUrl: installation.baseUrl },
      webhook: { url: webhookUrl.toString(), secret: webhookSecret, header: 'x-arcticshift-webhook-secret', note: 'Configure the URL directly in the Airbyte webhook settings. The secret is embedded in the URL and also supplied separately for providers that support custom headers. Copy it now; it is stored encrypted and is not returned again.' },
    }, { status: 201 });
  } catch {
    return NextResponse.json({ error: { code: 'INSTALLATION_SAVE_FAILED', message: 'Could not save the installation. Check the server logs and database connection.' } }, { status: 500 });
  }
}
