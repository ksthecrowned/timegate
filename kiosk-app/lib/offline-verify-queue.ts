import * as FileSystem from "expo-file-system/legacy";
import {
  verifyFacePhoto,
  verifyNfcBadge,
  isRetryableVerificationError,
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
const MAX_QUEUE = 80;
const MAX_ATTEMPTS = 30;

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

async function writeQueue(items: PendingVerifyItem[]) {
  await FileSystem.writeAsStringAsync(
    QUEUE_FILE,
    JSON.stringify(items.slice(-MAX_QUEUE)),
  );
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getPendingVerifyCount(): Promise<number> {
  const queue = await readQueue();
  return queue.length;
}

export async function enqueueOfflineFaceVerification(
  photoUri: string,
): Promise<number> {
  await ensurePhotosDir();
  const id = makeId();
  const photoPath = `${PHOTOS_DIR}/${id}.jpg`;
  await FileSystem.copyAsync({ from: photoUri, to: photoPath });

  const queue = await readQueue();
  queue.push({
    id,
    kind: "face",
    photoPath,
    capturedAt: new Date().toISOString(),
    attempts: 0,
  });
  await writeQueue(queue);
  return Math.min(queue.length, MAX_QUEUE);
}

export async function enqueueOfflineNfcVerification(
  badgeUid: string,
): Promise<number> {
  const queue = await readQueue();
  queue.push({
    id: makeId(),
    kind: "nfc",
    badgeUid: badgeUid.trim(),
    capturedAt: new Date().toISOString(),
    attempts: 0,
  });
  await writeQueue(queue);
  return Math.min(queue.length, MAX_QUEUE);
}

export async function enqueueOfflineVerification(
  photoUri: string,
): Promise<number> {
  return enqueueOfflineFaceVerification(photoUri);
}

async function syncOne(
  item: PendingVerifyItem,
  timeoutMs: number,
): Promise<"ok" | "retry" | "drop"> {
  if (item.attempts >= MAX_ATTEMPTS) {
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
    if (isRetryableVerificationError(error)) {
      return "retry";
    }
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
  const remaining: PendingVerifyItem[] = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const verdict = await syncOne(item, timeoutMs);
    if (verdict === "ok") {
      synced += 1;
      await cleanupItem(item);
    } else if (verdict === "retry") {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: "Sync interrupted (server busy or connectivity)",
      });
      for (let j = i + 1; j < queue.length; j++) {
        remaining.push(queue[j]);
      }
      break;
    } else {
      dropped += 1;
      await cleanupItem(item);
    }
  }

  await writeQueue(remaining);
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
