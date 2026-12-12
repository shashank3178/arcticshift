import { createHash, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { decrypt } from '@/lib/crypto';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';

function redactPayload(value: unknown, depth = 0): unknown {
  if (depth > 12) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 500).map(item => redactPayload(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !/(password|secret|token|authorization|credential|api[_-]?key|private[_-]?key)/i.test(key))
      .slice(0, 500)
      .map(([key, item]) => [key, redactPayload(item, depth + 1)]));
  }
  if (typeof value === 'string') return value.slice(0, 20_000);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  return String(value);
}

function dateOf(value: unknown): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function POST(request: Request, { params }: { params: Promise<{ installationId: string }> }) {
  const { installationId } = await params;
  const installation = await db.engineInstallation.findFirst({
    where: { id: installationId, enabled: true },
    select: { id: true, encryptedWebhookSecret: true },
  });
  if (!installation?.encryptedWebhookSecret) {
    return NextResponse.json({ error: 'Webhook endpoint is not configured.' }, { status: 404 });
  }

  const requestUrl = new URL(request.url);
  const supplied = request.headers.get('x-arcticshift-webhook-secret') ?? requestUrl.searchParams.get('token') ?? '';
  const expected = decrypt(installation.encryptedWebhookSecret);
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(expected);
  if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) {
    return NextResponse.json({ error: 'Invalid webhook authentication.' }, { status: 401 });
  }

  const maxPayloadBytes = 256 * 1024;
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > maxPayloadBytes) return NextResponse.json({ error: 'Webhook payload exceeds 256 KB.' }, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ error: 'Webhook payload is required.' }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxPayloadBytes) {
      await reader.cancel();
      return NextResponse.json({ error: 'Webhook payload exceeds 256 KB.' }, { status: 413 });
    }
    chunks.push(value);
  }
  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) { bodyBytes.set(chunk, offset); offset += chunk.byteLength; }
  const raw = new TextDecoder().decode(bodyBytes);
  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Expected a JSON object.');
    payload = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON webhook payload.' }, { status: 400 });
  }

  const headerEventId = request.headers.get('x-airbyte-event-id')?.trim();
  const payloadEventId = payload.id == null ? '' : String(payload.id).trim();
  const eventKey = (headerEventId || payloadEventId || createHash('sha256').update(raw).digest('hex')).slice(0, 200);
  const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>;
  const connection = data.connection && typeof data.connection === 'object'
    ? data.connection as Record<string, unknown>
    : {};
  const eventType = String(
    payload.eventType ?? payload.type ?? payload.event ??
    (data.success === true ? 'sync_succeeded' : data.success === false ? 'sync_failed' : 'unknown')
  ).slice(0, 120);
  const externalConnectionId = connection.id ?? data.connectionId ?? data.connection_id;
  const externalJobId = data.jobId ?? data.job_id;
  const occurredAt = dateOf(payload.createdAt ?? payload.created_at ?? payload.eventDate ?? payload.event_date ?? payload.timestamp ?? data.createdAt);
  const safePayload = redactPayload(payload) as Prisma.InputJsonValue;

  try {
    const event = await db.providerEvent.create({
      data: {
        installationId,
        eventKey,
        eventType,
        externalConnectionId: externalConnectionId == null ? null : String(externalConnectionId).slice(0, 200),
        externalJobId: externalJobId == null ? null : String(externalJobId).slice(0, 200),
        occurredAt,
        payload: safePayload,
      },
      select: { id: true, eventType: true, receivedAt: true },
    });
    return NextResponse.json({ accepted: true, duplicate: false, event }, { status: 202 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ accepted: true, duplicate: true }, { status: 202 });
    }
    return NextResponse.json({ error: 'Could not persist provider event.' }, { status: 500 });
  }
}
