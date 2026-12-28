import { beforeEach, expect, mock, test } from "bun:test";

/** Disque en mémoire, et une borne qu'on branche ou débranche. */
const files = new Map<string, string>();
let send: (id: string) => Promise<void> = async () => {};

class NetworkError extends Error {}
class BusyError extends Error {}

mock.module("expo-file-system/legacy", () => ({
  documentDirectory: "/d/",
  getInfoAsync: async (p: string) => ({ exists: files.has(p) }),
  makeDirectoryAsync: async (p: string) => void files.set(p, ""),
  readAsStringAsync: async (p: string) => files.get(p)!,
  writeAsStringAsync: async (p: string, v: string) => void files.set(p, v),
  copyAsync: async ({ to }: { to: string }) => void files.set(to, "photo"),
  deleteAsync: async (p: string) => void files.delete(p),
}));
mock.module("./timegate", () => ({
  verifyNfcBadge: (uid: string) => send(uid),
  verifyFacePhoto: async (_: string, __: number, o: { idempotencyKey: string }) => send(o.idempotencyKey),
  isRetryableVerificationError: (e: unknown) => e instanceof NetworkError || e instanceof BusyError,
  shouldKeepForLater: (e: unknown) => e instanceof NetworkError,
}));

const queue = await import("./offline-verify-queue");

beforeEach(() => {
  files.clear();
  send = async () => {};
});

test("une longue coupure ne fait perdre aucun pointage", async () => {
  await queue.enqueueOfflineNfcVerification("A");
  send = async () => {
    throw new NetworkError();
  };
  for (let i = 0; i < 200; i++) await queue.syncOfflineVerifications();
  expect(await queue.getPendingVerifyCount()).toBe(1);

  send = async () => {};
  expect(await queue.syncOfflineVerifications()).toMatchObject({ synced: 1, pending: 0 });
});

test("un pointage ajouté pendant l'envoi reste dans la file", async () => {
  await queue.enqueueOfflineNfcVerification("A");
  send = async (uid) => {
    if (uid === "A") await queue.enqueueOfflineNfcVerification("B");
  };
  await queue.syncOfflineVerifications();
  expect(await queue.getPendingVerifyCount()).toBe(1);
});

test("un pointage que le serveur n'arrive pas à traiter n'en bloque pas d'autres", async () => {
  await queue.enqueueOfflineNfcVerification("A");
  await queue.enqueueOfflineNfcVerification("B");
  const sent: string[] = [];
  send = async (uid) => {
    if (uid === "A") throw new BusyError();
    sent.push(uid);
  };
  await queue.syncOfflineVerifications();
  expect(sent).toEqual(["B"]);
  expect(await queue.getPendingVerifyCount()).toBe(1);
});

test("deux cents passages hors ligne tiennent dans la file", async () => {
  for (let i = 0; i < 200; i++) await queue.enqueueOfflineNfcVerification(`E${i}`);
  expect(await queue.getPendingVerifyCount()).toBe(200);
});
