// eslint-disable-next-line @typescript-eslint/no-require-imports -- env.js is CommonJS voor Expo.
const { loadEnv } = require('./env.js') as typeof import('./env.js');

describe('configuratie', () => {
  it('gebruikt lokaal de laptop via de emulator', () => {
    // Act
    const env = loadEnv({});

    // Assert
    expect(env).toMatchObject({
      APP_ENV: 'development',
      API_URL: 'http://localhost:8100',
      PACKAGE: 'nl.qweon.chauffeur.dev',
    });
  });

  it('eist https buiten de laptop', () => {
    expect(() =>
      loadEnv({ EXPO_PUBLIC_APP_ENV: 'production', QWEON_API_URL: 'http://api.qweon.nl' }),
    ).toThrow(/https/);
  });

  it('eist een API-adres voor een productiebuild', () => {
    expect(() => loadEnv({ EXPO_PUBLIC_APP_ENV: 'production' })).toThrow(/API_URL/);
  });

  it('haalt een schuine streep aan het eind weg', () => {
    // Act
    const env = loadEnv({
      EXPO_PUBLIC_APP_ENV: 'production',
      QWEON_API_URL: 'https://api.qweon.nl/',
    });

    // Assert
    expect(env.API_URL).toBe('https://api.qweon.nl');
  });
});
