import { beforeEach, expect, mock, test } from 'bun:test';

const store = new Map<string, string>();
mock.module('expo-secure-store', () => ({
  getItemAsync: async (k: string) => store.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    if (!/^[\w.-]+$/.test(k)) throw new Error('Invalid key provided to SecureStore');
    store.set(k, v);
  },
  deleteItemAsync: async (k: string) => void store.delete(k),
}));
mock.module('expo-constants', () => ({ default: { expoConfig: null } }));
mock.module('react-native', () => ({ NativeModules: {}, Platform: { OS: 'android' } }));
mock.module('expo-device', () => ({ brand: null, modelName: null, osName: null, osVersion: null }));
mock.module('./push', () => ({ getPushPlatform: () => 'ANDROID' }));
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const { fetchApi, employeeApi, TOKEN_KEY } = await import('./api?real' as './api');
const { onLogout } = await import('./authEvents');
let loggedOut = 0;
onLogout(() => void loggedOut++);
const reply = (status: number, body: unknown) => {
  globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as never;
};
beforeEach(() => {
  loggedOut = 0;
  store.clear();
});

test('mauvais mot de passe : le message le dit, sans parler de session expirée', async () => {
  reply(401, { message: 'Identifiants incorrects' });
  await expect(employeeApi.login({ email: 'a@b.cg', password: 'x' })).rejects.toThrow('Identifiants incorrects');
  expect(loggedOut).toBe(0);
});

test('session refusée : retour à la connexion', async () => {
  store.set(TOKEN_KEY, 'jeton');
  reply(401, {});
  await expect(fetchApi('/employee/me')).rejects.toThrow('Session expirée');
  expect(loggedOut).toBe(1);
  expect(store.has(TOKEN_KEY)).toBe(false);
});

test('coupure réseau et panne serveur : message en français', async () => {
  globalThis.fetch = (async () => {
    throw new TypeError('Network request failed');
  }) as never;
  await expect(fetchApi('/employee/me')).rejects.toMatchObject({ status: 0, message: expect.stringContaining('réseau') });
  reply(500, { message: 'Internal server error' });
  await expect(fetchApi('/employee/me')).rejects.toThrow('momentanément');
});
