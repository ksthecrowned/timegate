import { employeeApi, removeToken } from './api';
import { dispatchLogout } from './authEvents';
import { clearPushSync, getSyncedPushToken } from './push-sync';

/** Déconnexion voulue : ce téléphone cesse aussi de recevoir les notifications du compte. */
export async function signOut(): Promise<void> {
  const pushToken = await getSyncedPushToken().catch(() => null);
  if (pushToken) {
    await Promise.race([
      employeeApi.removeDevice({ token: pushToken }).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  await clearPushSync().catch(() => undefined);
  await removeToken().catch(() => undefined);
  dispatchLogout();
}
