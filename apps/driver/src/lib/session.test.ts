import { createSessionStore } from './session';

function fakeSecureStore() {
  const values = new Map<string, string>();
  return {
    values,
    getItemAsync: jest.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      values.delete(key);
    }),
  };
}

describe('sessie', () => {
  const now = () => new Date('2026-09-25T08:00:00Z');

  it('geeft een geldig token terug', async () => {
    // Arrange
    const secure = fakeSecureStore();
    const session = createSessionStore(secure, now);
    await session.write('tok', '2026-10-25T08:00:00Z');

    // Act
    const token = await session.read();

    // Assert
    expect(token).toBe('tok');
  });

  it('wist een verlopen token en geeft niets terug', async () => {
    // Arrange
    const secure = fakeSecureStore();
    const session = createSessionStore(secure, now);
    await session.write('tok', '2026-09-25T07:59:59Z');

    // Act
    const token = await session.read();

    // Assert
    expect(token).toBeNull();
    expect(secure.values.size).toBe(0);
  });

  it('behandelt een token zonder vervaldatum als verlopen', async () => {
    // Arrange
    const secure = fakeSecureStore();
    secure.values.set('qweon.session.token', 'tok');
    const session = createSessionStore(secure, now);

    // Act
    const token = await session.read();

    // Assert
    expect(token).toBeNull();
    expect(secure.values.size).toBe(0);
  });

  it('wist bij uitloggen alles', async () => {
    // Arrange
    const secure = fakeSecureStore();
    const session = createSessionStore(secure, now);
    await session.write('tok', '2026-10-25T08:00:00Z');

    // Act
    await session.clear();

    // Assert
    expect(await session.read()).toBeNull();
    expect(secure.values.size).toBe(0);
  });
});
