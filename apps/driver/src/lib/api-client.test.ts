import { z } from 'zod';

import { ApiError, createApiClient, NetworkError } from './api-client';

function response(status: number, body?: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as Response;
}

function client(fetchFn: jest.Mock, token: string | null = 'tok-123') {
  const onUnauthorized = jest.fn();
  const api = createApiClient({
    baseUrl: 'https://api.test',
    getToken: async () => token,
    onUnauthorized,
    fetchFn: fetchFn as unknown as typeof fetch,
  });
  return { api, onUnauthorized };
}

describe('API-client', () => {
  it('stuurt het token als Bearer en controleert het antwoord', async () => {
    // Arrange
    const fetchFn = jest.fn().mockResolvedValue(response(200, { trip: null }));
    const { api } = client(fetchFn);

    // Act
    const result = await api.request('/api/driver/trips/today', {
      schema: z.object({ trip: z.null() }),
    });

    // Assert
    expect(result).toEqual({ trip: null });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.test/api/driver/trips/today');
    expect(init.headers.Authorization).toBe('Bearer tok-123');
  });

  it('wist de sessie bij 401 en geeft de melding van de API door', async () => {
    // Arrange
    const fetchFn = jest
      .fn()
      .mockResolvedValue(
        response(401, { detail: { code: 'UNAUTHENTICATED', message: 'Log opnieuw in.' } }),
      );
    const { api, onUnauthorized } = client(fetchFn);

    // Act
    const error = await api.request('/api/driver/me').catch((caught: unknown) => caught);

    // Assert
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Log opnieuw in.',
    });
  });

  it('stuurt zonder token niets en gaat naar inloggen', async () => {
    // Arrange
    const fetchFn = jest.fn();
    const { api, onUnauthorized } = client(fetchFn, null);

    // Act
    const error = await api.request('/api/driver/me').catch((caught: unknown) => caught);

    // Assert
    expect(fetchFn).not.toHaveBeenCalled();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({ status: 401, code: 'NOT_SIGNED_IN' });
  });

  it('laat een mislukte inlogpoging de sessie niet wissen', async () => {
    // Arrange
    const fetchFn = jest
      .fn()
      .mockResolvedValue(
        response(401, { detail: { code: 'INVALID_CREDENTIALS', message: 'Onjuist.' } }),
      );
    const { api, onUnauthorized } = client(fetchFn, null);

    // Act
    const error = await api
      .request('/api/driver/login', {
        method: 'POST',
        body: { email: 'a', password: 'b' },
        skipAuth: true,
      })
      .catch((caught: unknown) => caught);

    // Assert
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(error).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(fetchFn.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('maakt van geen verbinding een NetworkError', async () => {
    // Arrange
    const fetchFn = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const { api } = client(fetchFn);

    // Act
    const error = await api.request('/api/driver/me').catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(NetworkError);
  });

  it('weigert een antwoord dat niet klopt met de verwachte vorm', async () => {
    // Arrange
    const fetchFn = jest.fn().mockResolvedValue(response(200, { trip: 'raar' }));
    const { api } = client(fetchFn);

    // Act
    const error = await api
      .request('/api/driver/trips/today', { schema: z.object({ trip: z.null() }) })
      .catch((caught: unknown) => caught);

    // Assert
    expect(error).toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});
