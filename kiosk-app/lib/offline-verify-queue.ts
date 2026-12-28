import * as FileSystem from "expo-file-system/legacy";
import {
  verifyFacePhoto,
  verifyNfcBadge,
  isRetryableVerificationError,
  shouldKeepForLater,
} from "./timegate";

/**
 * Offline verify queue.
 *
 * Two kinds of items are supported:
 *  - "face"  → a captured photo on disk, retried via verifyFacePhoto
 *  - "nfc"   → a badge UID string, retried via verifyNfcBadge
 *
 * QR pointage is not queued here: the kiosk displays a challenge QR;
 * the employee app scans and syncs offline punches itself.
 */
type PendingVerifyItem = {
  id: string;
  kind: "face" | "nfc";
  photoPath?: string;
  badgeUid?: string;
  capturedAt: string;
  attempts: number;
  lastError?: string;
};

const QUEUE_FILE = `${FileSystem.documentDirectory}timegate-offline-verify-queue.json`;
const PHOTOS_DIR = `${FileSystem.documentDirectory}offline-verify-photos`;
const MAX_QUEUE = 1000;
/** L'ancienneté acceptée se règle côté serveur (7 jours au plus) : la borne n'abandonne pas avant. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Serveur débordé : inutile d'insister sur toute la file. */
const MAX_BUSY_IN_A_ROW = 3;

let syncInFlight: Promise<{ synced: number; pending: number; dropped: number }> | null =
  null;

async function ensurePhotosDir() {
  const info = await FileSystem.getInfoAsync(PHOTOS_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(PHOTOS_DIR, { intermediates: true });
  }
}

async function readQueue(): Promise<PendingVerifyItem[]> {
  const info = await FileSystem.getInfoAsync(QUEUE_FILE);
  if (!info.exists) return [];
  try {
    const raw = await FileSystem.readAsStringAsync(QUEUE_FILE);
    const parsed = JSON.parse(raw) as Array<
      Omit<PendingVerifyItem, "kind"> & { kind?: string; qrPayload?: string }
    >;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item.kind !== "qr")
      .map((item) => ({
        ...item,
        kind: (item.kind === "nfc" ? "nfc" : "face") as PendingVerifyItem["kind"],
        attempts: Number(item.attempts ?? 0),
      }));
  } catch {
    return [];
  }
}

/** Une modification à la fois : un passage ajouté pendant un envoi ne doit pas être effacé. */
let queueLock: Promise<unknown> = Promise.resolve();
function updateQueue(
  change: (items: PendingVerifyItem[]) => PendingVerifyItem[],
): Promise<PendingVerifyItem[]> {
  const run = queueLock.then(async () => {
    const next = change(await readQueue()).slice(-MAX_QUEUE);
    await writeQueue(next);
    return next;
  });
  queueLock = run.catch(() => undefined);
  return run;
}

async function writeQueue(items: PendingVerifyItem[]) {
  await FileSystem.writeAsStringAsync(
    QUEUE_FILE,
    JSON.stringify(items),
  );
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getPendingVerifyCount(): Promise<number> {
  const queue = await readQueue();
  return queue.length;
}

/** Reprend l'identifiant et l'heure de l'essai en direct : s'il était arrivé quand même, il ne compte qu'une fois. */
type LiveAttempt = { id?: string; capturedAt?: Date };

export async function enqueueOfflineFaceVerification(
  photoUri: string,
  live: LiveAttempt = {},
): Promise<number> {
  await ensurePhotosDir();
  const id = live.id ?? makeId();
  const photoPath = `${PHOTOS_DIR}/${id}.jpg`;
  await FileSystem.copyAsync({ from: photoUri, to: photoPath });

  const capturedAt = (live.capturedAt ?? new Date()).toISOString();
  const queue = await updateQueue((items) => [
    ...items,
    { id, kind: "face", photoPath, capturedAt, attempts: 0 },
  ]);
  return queue.length;
}

export async function enqueueOfflineNfcVerification(
  badgeUid: string,
  live: LiveAttempt = {},
): Promise<number> {
  const capturedAt = (live.capturedAt ?? new Date()).toISOString();
  const queue = await updateQueue((items) => [
    ...items,
    { id: live.id ?? makeId(), kind: "nfc", badgeUid: badgeUid.trim(), capturedAt, attempts: 0 },
  ]);
  return queue.length;
}

export async function enqueueOfflineVerification(
  photoUri: string,
  live: LiveAttempt = {},
): Promise<number> {
  return enqueueOfflineFaceVerification(photoUri, live);
}

async function syncOne(
  item: PendingVerifyItem,
  timeoutMs: number,
): Promise<"ok" | "stop" | "busy" | "drop"> {
  if (Date.now() - new Date(item.capturedAt).getTime() > MAX_AGE_MS) {
    return "drop";
  }
  try {
    if (item.kind === "nfc") {
      if (!item.badgeUid) {
        return "drop";
      }
      await verifyNfcBadge(item.badgeUid, {
        idempotencyKey: item.id,
        offlineSync: true,
        capturedAt: item.capturedAt,
      });
    } else {
      if (!item.photoPath) {
        return "drop";
      }
      await verifyFacePhoto(item.photoPath, timeoutMs, {
        offlineSync: true,
        capturedAt: item.capturedAt,
        idempotencyKey: item.id,
      });
    }
    return "ok";
  } catch (error) {
    if (shouldKeepForLater(error)) return "stop";
    if (isRetryableVerificationError(error)) return "busy";
    return "drop";
  }
}

async function cleanupItem(item: PendingVerifyItem): Promise<void> {
  if (item.kind === "face" && item.photoPath) {
    try {
      await FileSystem.deleteAsync(item.photoPath, { idempotent: true });
    } catch {
      // Ignore cleanup errors — the queue entry is already settled.
    }
  }
}

async function syncOfflineVerificationsOnce(
  timeoutMs: number,
): Promise<{ synced: number; pending: number; dropped: number }> {
  const queue = await readQueue();
  if (!queue.length) return { synced: 0, pending: 0, dropped: 0 };

  let synced = 0;
  let dropped = 0;
  let busyInARow = 0;
  const failed = new Set<string>();

  for (const item of queue) {
    const verdict = await syncOne(item, timeoutMs);
    if (verdict === "stop") break;
    if (verdict === "busy") {
      failed.add(item.id);
      busyInARow += 1;
      if (busyInARow >= MAX_BUSY_IN_A_ROW) break;
      continue;
    }
    busyInARow = 0;
    if (verdict === "ok") synced += 1;
    else dropped += 1;
    // Retiré tout de suite : si l'app s'arrête, rien n'est envoyé deux fois.
    await updateQueue((items) => items.filter((row) => row.id !== item.id));
    await cleanupItem(item);
  }

  const remaining = await updateQueue((items) =>
    items.map((row) =>
      failed.has(row.id)
        ? { ...row, attempts: row.attempts + 1, lastError: "Serveur occupé" }
        : row,
    ),
  );
  return { synced, pending: remaining.length, dropped };
}

export async function syncOfflineVerifications(
  timeoutMs = 60_000,
): Promise<{ synced: number; pending: number; dropped: number }> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = syncOfflineVerificationsOnce(timeoutMs).finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}
