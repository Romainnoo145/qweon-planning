import type { z } from 'zod';

/** Verwachte fout uit de API, met een Nederlandse melding die direct getoond mag worden. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const NETWORK_MESSAGE = 'Geen verbinding met Qweon. Controleer je internet en probeer het opnieuw.';
const GENERIC_MESSAGE = 'Er ging iets mis. Probeer het opnieuw.';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RequestOptions<T> {
  method?: Method;
  body?: unknown;
  schema?: z.ZodType<T>;
  signal?: AbortSignal;
}

function errorFromBody(status: number, body: unknown): ApiError {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const { code, message } = detail as { code?: unknown; message?: unknown };
    if (typeof message === 'string') {
      return new ApiError(status, message, typeof code === 'string' ? code : `http_${status}`);
    }
  }
  if (Array.isArray(detail) || status === 422) {
    return new ApiError(status, 'Controleer de invoer.', 'validation');
  }
  if (typeof detail === 'string' && status < 500) {
    return new ApiError(status, detail, `http_${status}`);
  }
  return new ApiError(status, GENERIC_MESSAGE, `http_${status}`);
}

/**
 * Enige plek die met de Qweon-API praat. Stuurt altijd X-Qweon-Client mee: de API eist die
 * header bij muterende verzoeken met een sessiecookie (bescherming tegen cross-site verzoeken).
 */
export async function apiRequest<T = void>(
  path: string,
  { method = 'GET', body, schema, signal }: RequestOptions<T> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Qweon-Client': 'web',
        ...(body === undefined
          ? {}
          : {
              'Content-Type':
                body instanceof Blob ? body.type || 'application/octet-stream' : 'application/json',
            }),
      },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, NETWORK_MESSAGE, 'network');
  }

  const text = response.status === 204 ? '' : await response.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  if (!response.ok) throw errorFromBody(response.status, parsed);
  if (!schema) return undefined as T;
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new ApiError(response.status, GENERIC_MESSAGE, 'invalid_response');
  }
  return result.data;
}
