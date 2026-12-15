// Sessie van de chauffeur. Het token staat alleen in de beveiligde opslag van het toestel
// (expo-secure-store, Android Keystore), nooit in gewone opslag of in logs.
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'qweon.session.token';
const EXPIRES_KEY = 'qweon.session.expires';

export interface SessionStore {
  read: () => Promise<string | null>;
  write: (token: string, expiresAt: string) => Promise<void>;
  clear: () => Promise<void>;
}

/** Leest het token; een verlopen token wordt meteen gewist zodat de app naar inloggen gaat. */
export function createSessionStore(
  secure: Pick<
    typeof SecureStore,
    'getItemAsync' | 'setItemAsync' | 'deleteItemAsync'
  > = SecureStore,
  now: () => Date = () => new Date(),
): SessionStore {
  async function clear() {
    await secure.deleteItemAsync(TOKEN_KEY);
    await secure.deleteItemAsync(EXPIRES_KEY);
  }

  return {
    async read() {
      const [token, expires] = await Promise.all([
        secure.getItemAsync(TOKEN_KEY),
        secure.getItemAsync(EXPIRES_KEY),
      ]);
      if (!token) return null;
      const expiry = expires ? Date.parse(expires) : Number.NaN;
      if (Number.isNaN(expiry) || expiry <= now().getTime()) {
        await clear();
        return null;
      }
      return token;
    },
    async write(token, expiresAt) {
      await secure.setItemAsync(TOKEN_KEY, token);
      await secure.setItemAsync(EXPIRES_KEY, expiresAt);
    },
    clear,
  };
}
