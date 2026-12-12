import { randomBytes } from 'node:crypto';
import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { NextResponse } from 'next/server';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const installation = await db.engineInstallation.findFirst({
    where: { id, organizationId: auth.org.id, enabled: true },
    select: { id: true, name: true },
  });
  if (!installation) return NextResponse.json({ error: { message: 'Installation not found or disabled.' } }, { status: 404 });

  const secret = randomBytes(32).toString('hex');
  const rotatedAt = new Date();
  await db.$transaction([
    db.engineInstallation.update({
      where: { id },
      data: { encryptedWebhookSecret: encrypt(secret) },
    }),
    db.providerCapability.upsert({
      where: { installationId_capabilityKey: { installationId: id, capabilityKey: 'webhook_receiver' } },
      create: { installationId: id, capabilityKey: 'webhook_receiver', status: 'AVAILABLE', checkedAt: rotatedAt, details: { mechanism: 'ArcticShift authenticated webhook receiver' } },
      update: { status: 'AVAILABLE', checkedAt: rotatedAt, details: { mechanism: 'ArcticShift authenticated webhook receiver' } },
    }),
    db.auditEvent.create({
      data: { organizationId: auth.org.id, userId: auth.user.id, action: 'engine.webhook_secret.rotated', resourceType: 'EngineInstallation', resourceId: id },
    }),
  ]);

  const url = new URL('/api/webhooks/airbyte/' + id, process.env.APP_BASE_URL || request.url);
  url.searchParams.set('token', secret);
  return NextResponse.json({
    webhook: { url: url.toString(), secret, note: 'Configure this URL in the provider webhook settings. The previous URL is now invalid. Copy this secret now; it will not be returned again.' },
  });
}
