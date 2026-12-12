import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/crypto', () => ({ decrypt: (value: string) => value }));
vi.mock('@/lib/db', () => ({ db: { engineInstallation: { findFirst: vi.fn() } } }));

import { MigrationEngineClient } from './client';

describe('MigrationEngineClient token lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refreshes an expired/unauthorized token once and retries the provider request', async () => {
    let tokenRequests = 0;
    let apiRequests = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/applications/token')) {
        tokenRequests += 1;
        return new Response(JSON.stringify({ access_token: `token-${tokenRequests}`, expires_in: 3600 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      apiRequests += 1;
      if (apiRequests === 1) return new Response('unauthorized', { status: 401 });
      return new Response(JSON.stringify({ accepted: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new MigrationEngineClient({
      id: `token-refresh-test-${Date.now()}-${Math.random()}`,
      baseUrl: 'https://airbyte.example/api',
      encryptedClientId: 'client-id',
      encryptedClientSecret: 'client-secret',
    });

    await expect(client.request<{ accepted: boolean }>('jobs/123')).resolves.toEqual({ accepted: true });
    expect(tokenRequests).toBe(2);
    expect(apiRequests).toBe(2);
  });
});
