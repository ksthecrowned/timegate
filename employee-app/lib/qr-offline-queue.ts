import * as SecureStore from 'expo-secure-store';

import { ApiError, employeeApi, getSessionUserId } from './api';

export { isNetworkishError } from './networkError';

const QUEUE_KEY = 'timegate_qr_offline_queue_v2';
const MAX_QUEUE = 100;
/** Au-delà, le serveur refuse de toute façon : l'ancienneté acceptée va jusqu'à 7 jours. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SYNC_BATCH = 50;

export type QrOfflineItem = {
  clientId: string;
  payload: string;
  /** Compte qui a scanné : un autre compte sur le même téléphone ne doit pas l'envoyer. */
  userId?: string;
  scannedAt: string;
  attempts: number;
  lastAttemptAt?: string;
  lastErrorCode?: string;
};

export type QrSyncSummary = {
  synced: number;
  failed: number;
  pending: number;
  lastMessage?: string;
  lastErrorCode?: string;
};

function randomClientId(): string {
  return `qr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function payloadFingerprint(payload: string): string {
  // Lightweight stable key without crypto module (RN-friendly).
  let h = 0;
  for (let i = 0; i < payload.length; i++) {
    h = (h * 31 + payload.charCodeAt(i)) | 0;
  }
  return `p${h}_${payload.length}`;
}

async function readQueue(): Promise<QrOfflineItem[]> {
  const raw = await SecureStore.getItemAsync(QUEUE_KEY);
  if (!raw) {
    // migrate v1 key if present
    const legacy = await SecureStore.getItemAsync('timegate_qr_offline_queue');
    if (!legacy) return [];
    try {
      const parsed = JSON.parse(legacy) as Array<Partial<QrOfflineItem>>;
      const migrated = (Array.isArray(parsed) ? parsed : [])
        .filter((item) => item?.clientId && item?.payload && item?.scannedAt)
        .map((item) => ({
          clientId: String(item.clientId),
          payload: String(item.payload),
          scannedAt: String(item.scannedAt),
          attempts: Number(item.attempts ?? 0),
          lastAttemptAt: item.lastAttemptAt,
          lastErrorCode: item.lastErrorCode,
        }));
      await writeQueue(migrated);
      await SecureStore.deleteItemAsync('timegate_qr_offline_queue');
      return migrated;
    } catch {
      return [];
    }
  }
  try {
    const parsed = JSON.parse(raw) as QrOfflineItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: QrOfflineItem[]): Promise<void> {
  if (items.length === 0) {
    await SecureStore.deleteItemAsync(QUEUE_KEY);
    return;
  }
  await SecureStore.setItemAsync(QUEUE_KEY, JSON.stringify(items.slice(-MAX_QUEUE)));
}

/** Une modification à la fois : un scan fait pendant un envoi ne doit pas être effacé. */
let queueLock: Promise<unknown> = Promise.resolve();
function updateQueue(change: (items: QrOfflineItem[]) => QrOfflineItem[]): Promise<QrOfflineItem[]> {
  const run = queueLock.then(async () => {
    const next = change(await readQueue());
    await writeQueue(next);
    return next;
  });
  queueLock = run.catch(() => undefined);
  return run;
}

async function myQueue(): Promise<QrOfflineItem[]> {
  const userId = await getSessionUserId();
  return (await readQueue()).filter((item) => !item.userId || item.userId === userId);
}

export async function getQrOfflineQueueCount(): Promise<number> {
  return (await myQueue()).length;
}

export async function listQrOfflineQueue(): Promise<QrOfflineItem[]> {
  return myQueue();
}

export async function enqueueQrOfflineScan(payload: string): Promise<QrOfflineItem> {
  const trimmed = payload.trim();
  const fingerprint = payloadFingerprint(trimmed);
  const item: QrOfflineItem = {
    clientId: randomClientId(),
    payload: trimmed,
    userId: (await getSessionUserId()) ?? undefined,
    scannedAt: new Date().toISOString(),
    attempts: 0,
  };
  const same = (row: QrOfflineItem) =>
    row.userId === item.userId && payloadFingerprint(row.payload) === fingerprint;
  const queue = await updateQueue((items) => (items.some(same) ? items : [...items, item]));
  return queue.find(same) ?? item;
}

let syncInFlight: Promise<QrSyncSummary> | null = null;

/** Refus définitifs : renvoyer le même scan ne changerait rien. */
const FINAL_ERRORS = new Set(['ALREADY_USED', 'INVALID_OR_EXPIRED', 'INVALID_SCANNED_AT']);

async function syncOnce(): Promise<QrSyncSummary> {
  const queue = await myQueue();
  if (queue.length === 0) return { synced: 0, failed: 0, pending: 0 };

  const batch = [...queue]
    .sort((a, b) => a.scannedAt.localeCompare(b.scannedAt))
    .slice(0, SYNC_BATCH);
  const settled = new Set<string>();
  const errors = new Map<string, string | undefined>();
  const summary: QrSyncSummary = { synced: 0, failed: 0, pending: 0 };

  try {
    const { results } = await employeeApi.syncQrPunches(
      batch.map(({ clientId, payload, scannedAt }) => ({ clientId, payload, scannedAt })),
    );
    for (const result of results) {
      summary.lastMessage = result.message;
      if (result.ok) {
        summary.synced += 1;
        settled.add(result.clientId);
        continue;
      }
      summary.failed += 1;
      summary.lastErrorCode = result.errorCode;
      if (FINAL_ERRORS.has(result.errorCode)) settled.add(result.clientId);
      else errors.set(result.clientId, result.errorCode);
    }
  } catch (err) {
    summary.lastMessage = err instanceof ApiError ? err.message : 'Envoi impossible pour le moment';
    summary.lastErrorCode = err instanceof ApiError && err.status === 403 ? 'FORBIDDEN' : 'ERROR';
  }

  const now = Date.now();
  await updateQueue((items) =>
    items
      .filter((item) => !settled.has(item.clientId))
      .filter((item) => now - new Date(item.scannedAt).getTime() <= MAX_AGE_MS)
      .map((item) =>
        batch.some((row) => row.clientId === item.clientId)
          ? {
              ...item,
              attempts: item.attempts + 1,
              lastAttemptAt: new Date(now).toISOString(),
              lastErrorCode: errors.get(item.clientId) ?? item.lastErrorCode,
            }
          : item,
      ),
  );
  summary.pending = (await myQueue()).length;
  return summary;
}

export async function syncQrOfflineQueue(): Promise<QrSyncSummary> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = syncOnce();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}
