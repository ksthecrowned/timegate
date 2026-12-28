import { beforeEach, expect, mock, test } from 'bun:test';

const store = new Map<string, string>();
class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}
type Item = { clientId: string; payload: string };
let send: (items: Item[]) => Promise<{ results: unknown[] }>;
let user: string | null = 'kevin';

mock.module('expo-secure-store', () => ({
  getItemAsync: async (k: string) => store.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void store.set(k, v),
  deleteItemAsync: async (k: string) => void store.delete(k),
}));
mock.module('./api', () => ({
  ApiError,
  employeeApi: { syncQrPunches: (items: Item[]) => send(items) },
  getSessionUserId: async () => user,
}));

const queue = await import('./qr-offline-queue');
const accept = async (items: Item[]) => ({
  results: items.map((i) => ({ clientId: i.clientId, ok: true, message: 'ok' })),
});

beforeEach(() => {
  store.clear();
  send = accept;
  user = 'kevin';
});

test('une longue coupure ne fait perdre aucun pointage', async () => {
  await queue.enqueueQrOfflineScan('A');
  send = async (items) => ({
    results: items.map((i) => ({ clientId: i.clientId, ok: false, errorCode: 'ERROR', message: 'x' })),
  });
  for (let i = 0; i < 60; i++) await queue.syncQrOfflineQueue();
  expect(await queue.getQrOfflineQueueCount()).toBe(1);
  send = accept;
  expect(await queue.syncQrOfflineQueue()).toMatchObject({ synced: 1, pending: 0 });
});

test("un scan fait pendant l'envoi reste dans la file", async () => {
  await queue.enqueueQrOfflineScan('A');
  send = async (items) => {
    await queue.enqueueQrOfflineScan('B');
    return accept(items);
  };
  await queue.syncQrOfflineQueue();
  expect(await queue.getQrOfflineQueueCount()).toBe(1);
});

test('téléphone prêté : le scan de Kevin ne pointe pas pour Grâce', async () => {
  await queue.enqueueQrOfflineScan('A');
  user = 'grace';
  const sent: Item[] = [];
  send = async (items) => {
    sent.push(...items);
    return accept(items);
  };
  await queue.syncQrOfflineQueue();
  expect(sent).toEqual([]);
  user = 'kevin';
  expect(await queue.syncQrOfflineQueue()).toMatchObject({ synced: 1 });
});
