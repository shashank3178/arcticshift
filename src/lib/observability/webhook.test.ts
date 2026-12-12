import { describe, expect, it } from 'vitest';
import {
  buildAirbyteEventKey,
  redactAirbytePayload,
  verifyAirbyteWebhookSecret,
} from './webhook';

describe('Airbyte webhook boundary helpers', () => {
  it('compares secrets without accepting length or content mismatches', () => {
    expect(verifyAirbyteWebhookSecret('same-secret', 'same-secret')).toBe(true);
    expect(verifyAirbyteWebhookSecret('wrong-secret', 'same-secret')).toBe(false);
    expect(verifyAirbyteWebhookSecret('short', 'same-secret')).toBe(false);
  });

  it('prefers provider event IDs and otherwise derives a stable payload digest', () => {
    expect(buildAirbyteEventKey('payload', 'event-1', 'payload-id')).toBe('event-1');
    expect(buildAirbyteEventKey('payload', null, 'payload-id')).toBe('payload-id');
    expect(buildAirbyteEventKey('same-payload')).toBe(buildAirbyteEventKey('same-payload'));
    expect(buildAirbyteEventKey('different-payload')).not.toBe(buildAirbyteEventKey('same-payload'));
  });

  it('redacts sensitive keys recursively and bounds oversized values', () => {
    const result = redactAirbytePayload({
      data: { client_secret: 'hide', accessToken: 'hide', apiKey: 'hide', recordsCommitted: 12 },
    }) as { data: Record<string, unknown> };
    expect(result.data).toEqual({ recordsCommitted: 12 });
    expect(redactAirbytePayload('x'.repeat(20_010))).toHaveLength(20_000);
  });
});
