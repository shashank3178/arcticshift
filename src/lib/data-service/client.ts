import { decrypt } from '@/lib/crypto';
import { db } from '@/lib/db';

type CachedToken = { value: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();
const tokenRequests = new Map<string, Promise<string>>();

type DataServiceErrorBody = { message?: unknown; detail?: unknown; title?: unknown; error?: unknown };

function errorMessage(body: unknown, fallback: string) {
  if (typeof body === 'string') return body.slice(0, 400) || fallback;
  if (body && typeof body === 'object') {
    const value = body as DataServiceErrorBody;
    const message = value.message ?? value.detail ?? value.title ?? value.error;
    if (typeof message === 'string') return message.slice(0, 400);
  }
  return fallback;
}

export class DataServiceApiError extends Error {
  constructor(message: string, readonly status: number, readonly path: string) {
    super(message);
    this.name = 'DataServiceApiError';
  }
}

export class MigrationEngineClient {
  private readonly base: string;
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor(private readonly installation: {
    id: string;
    baseUrl: string;
    encryptedClientId: string;
    encryptedClientSecret: string;
  }) {
    this.base = installation.baseUrl.replace(/\/+$/, '');
    this.clientId = decrypt(installation.encryptedClientId);
    this.clientSecret = decrypt(installation.encryptedClientSecret);
  }

  private redact(value: string) {
    return value
      .replaceAll(this.clientSecret, '[REDACTED]')
      .replaceAll(this.clientId, '[REDACTED]')
      .replace(/(password|client_secret|access_token|api[_-]?key)\s*[:=]\s*[\"']?[^,\s\"']+/gi, '$1=[REDACTED]')
      .replace(new RegExp(['air', 'byte'].join(''), 'gi'), 'connected service');
  }

  private async getToken(force = false): Promise<string> {
    const cached = tokenCache.get(this.installation.id);
    if (!force && cached && cached.expiresAt > Date.now() + 30_000) return cached.value;

    const pending = tokenRequests.get(this.installation.id);
    if (!force && pending) return pending;

    const request = (async () => {
      const response = await fetch(`${this.base}/applications/token`, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({
          client_id: this.clientId,
          client_secret: this.clientSecret,
          'grant-type': 'client_credentials',
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });

      const raw = await response.text();
      let payload: { access_token?: string; expires_in?: number } = {};
      try { payload = raw ? JSON.parse(raw) : {}; } catch { /* handled below without exposing response body */ }
      if (!response.ok || !payload.access_token) {
        throw new DataServiceApiError(
          response.ok ? 'The connected service token endpoint returned no access token.' : this.redact(errorMessage(payload, `Authentication with the connected service failed (${response.status}).`)),
          response.status,
          'applications/token',
        );
      }

      const ttl = Number.isFinite(payload.expires_in) ? Math.max(30, payload.expires_in ?? 180) : 180;
      tokenCache.set(this.installation.id, { value: payload.access_token, expiresAt: Date.now() + ttl * 1000 });
      return payload.access_token;
    })();

    tokenRequests.set(this.installation.id, request);
    try {
      return await request;
    } finally {
      if (tokenRequests.get(this.installation.id) === request) tokenRequests.delete(this.installation.id);
    }
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const cleanPath = path.replace(/^\/+/, '');
    const url = `${this.base}/${cleanPath}`;
    const call = (token?: string) => {
      const headers = new Headers(init.headers);
      headers.set('accept', 'application/json');
      if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
      if (token) headers.set('authorization', `Bearer ${token}`);
      return fetch(url, {
        ...init,
        headers,
        cache: 'no-store',
        signal: init.signal ?? AbortSignal.timeout(25_000),
      });
    };

    let response = await call(await this.getToken());
    if (response.status === 401) {
      tokenCache.delete(this.installation.id);
      response = await call(await this.getToken(true));
    }

    if (!response.ok) {
      const raw = await response.text();
      let body: unknown = raw;
      try { body = raw ? JSON.parse(raw) : {}; } catch { /* preserve a concise text error */ }
      throw new DataServiceApiError(
        this.redact(errorMessage(body, `The connected service request failed (${response.status}).`)),
        response.status,
        cleanPath,
      );
    }
    if (response.status === 204) return {} as T;
    const raw = await response.text();
    if (!raw) return {} as T;
    try { return JSON.parse(raw) as T; }
    catch { throw new DataServiceApiError('The connected service returned an invalid JSON response.', response.status, cleanPath); }
  }
}

export async function engineFor(organizationId: string, id: string) {
  const installation = await db.engineInstallation.findFirst({
    where: { id, organizationId, enabled: true },
  });
  if (!installation) throw new Error('Data service installation not found or disabled.');
  return new MigrationEngineClient(installation);
}
