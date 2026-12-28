import * as SecureStore from 'expo-secure-store';

/** Lettres, chiffres, point, tiret et souligné seulement : tout autre caractère fait échouer SecureStore. */
const PUSH_SYNC_KEY = 'timegate_push_sync';

type PushSync = { token: string; userId: string };

async function read(): Promise<PushSync | null> {
  try {
    return JSON.parse((await SecureStore.getItemAsync(PUSH_SYNC_KEY)) ?? 'null') as PushSync | null;
  } catch {
    return null;
  }
}

export async function getSyncedPushToken(): Promise<string | null> {
  return (await read())?.token ?? null;
}

/** Déjà enregistré pour ce téléphone et ce compte ? */
export async function isPushSynced(token: string, userId: string): Promise<boolean> {
  const last = await read();
  return last?.token === token && last.userId === userId;
}

export async function markPushSynced(token: string, userId: string): Promise<void> {
  await SecureStore.setItemAsync(PUSH_SYNC_KEY, JSON.stringify({ token, userId }));
}

export async function clearPushSync(): Promise<void> {
  await SecureStore.deleteItemAsync(PUSH_SYNC_KEY);
}
