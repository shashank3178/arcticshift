import { createHash, timingSafeEqual } from 'node:crypto';

export function verifyAirbyteWebhookSecret(supplied: string, expected: string) {
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(expected);
  return suppliedBuffer.length === expectedBuffer.length && timingSafeEqual(suppliedBuffer, expectedBuffer);
}

export function buildAirbyteEventKey(raw: string, headerEventId?: string | null, payloadEventId?: string | null) {
  return (headerEventId?.trim() || payloadEventId?.trim() ||
    createHash('sha256').update(raw).digest('hex')).slice(0, 200);
}

export function redactAirbytePayload(value: unknown, depth = 0): unknown {
  if (depth > 12) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 500).map(item => redactAirbytePayload(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !/(password|secret|token|authorization|credential|api[_-]?key|private[_-]?key)/i.test(key))
      .slice(0, 500)
      .map(([key, item]) => [key, redactAirbytePayload(item, depth + 1)]));
  }
  if (typeof value === 'string') return value.slice(0, 20_000);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  return String(value);
}
