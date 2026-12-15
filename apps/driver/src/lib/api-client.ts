// HTTP-client voor de chauffeurs-API. Alleen fetch (geen axios, zoals de obytes-template wel doet):
// één plek voor het token, de time-out, de foutvorm en de 401-afhandeling.
import type { z } from 'zod';

import { errorSchema } from '@/lib/api-schemas';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Geen verbinding of time-out: het verzoek heeft de server (waarschijnlijk) niet bereikt. */
export class NetworkError extends Error {
  constructor(message = 'Geen verbinding met Qweon.') {
    super(message);
    this.name = 'NetworkError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getToken: () => Promise<string | null>;
  /** Sessie verlopen of ingetrokken: token wissen en terug naar inloggen. */
  onUnauthorized: () => void;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST';
  body?: unknown;
  schema?: z.ZodType<T>;
  /** Inloggen zelf mag bij 401 niet de sessie wissen of doorsturen. */
  skipAuth?: boolean;
}

const GENERIC = 'Er ging iets mis. Probeer het opnieuw.';

function errorFrom(status: number, payload: unknown): ApiError {
  const parsed = errorSchema.safeParse(payload);
  const detail = parsed.success ? parsed.data.detail : undefined;
  if (typeof detail === 'string') return new ApiError(status, `HTTP_${status}`, detail);
  if (detail && !Array.isArray(detail)) {
    return new ApiError(status, detail.code ?? `HTTP_${status}`, detail.message ?? GENERIC);
  }
  return new ApiError(status, `HTTP_${status}`, GENERIC);
}

export function createApiClient({
  baseUrl,
  getToken,
  onUnauthorized,
  fetchFn = fetch,
  timeoutMs = 20_000,
}: ApiClientOptions) {
  async function request<T = void>(path: string, options: RequestOptions<T> = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (!options.skipAuth) {
      const token = await getToken();
      if (!token) {
        onUnauthorized();
        throw new ApiError(401, 'NOT_SIGNED_IN', 'Log opnieuw in.');
      }
      headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });
    } catch {
      throw new NetworkError();
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 401 && !options.skipAuth) {
      onUnauthorized();
    }
    if (response.status === 204) return undefined as T;

    let payload: unknown = null;
    const text = await response.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        throw new ApiError(response.status, 'INVALID_RESPONSE', GENERIC);
      }
    }
    if (!response.ok) throw errorFrom(response.status, payload);
    if (!options.schema) return payload as T;
    const parsed = options.schema.safeParse(payload);
    if (!parsed.success) throw new ApiError(response.status, 'INVALID_RESPONSE', GENERIC);
    return parsed.data;
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;
