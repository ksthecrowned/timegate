import { useFonts } from 'expo-font';
import { useKeepAwake } from 'expo-keep-awake';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppErrorBoundary } from '../components/shared/AppErrorBoundary';
import { BRAND_FONTS } from '../components/ui/Text';
import { installGlobalErrorLogging } from '../lib/bootstrap-errors';
import {
  forceKioskLogout,
  KIOSK_ACCESS_REVOKED,
  KIOSK_SESSION_CHANGED,
  startKioskEventStream,
} from '../lib/kiosk-sse';
import { syncOfflineVerifications } from '../lib/offline-verify-queue';
import { getProvisionState, sendKioskHeartbeat } from '../lib/timegate';

installGlobalErrorLogging();

const KIOSK_HEARTBEAT_MS = 90_000;

export default function RootLayout() {
  const router = useRouter();
  const stopSseRef = useRef<(() => void) | null>(null);
  const loggingOutRef = useRef(false);
  // Une borne reste allumée : l'écran éteint, elle ne pointe plus et passe « hors ligne ».
  useKeepAwake();
  const [fontsLoaded, fontsError] = useFonts(BRAND_FONTS);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let active = true;

    const stopSse = () => {
      stopSseRef.current?.();
      stopSseRef.current = null;
    };

    const onAccessRevoked = async (reason: string) => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      stopSse();
      try {
        await forceKioskLogout(reason);
        router.replace('/');
      } finally {
        loggingOutRef.current = false;
      }
    };

    const ensureSse = async () => {
      const state = await getProvisionState();
      if (!active) return;
      if (state.hasToken) {
        if (!stopSseRef.current) {
          stopSseRef.current = startKioskEventStream({
            onAccessRevoked: (reason) => {
              void onAccessRevoked(reason);
            },
          });
        }
      } else {
        stopSse();
      }
    };

    const tick = async () => {
      const state = await getProvisionState();
      if (!state.hasToken) {
        stopSse();
        return;
      }
      try {
        await sendKioskHeartbeat();
      } catch (err) {
        const status =
          err && typeof err === 'object' && 'status' in err
            ? Number((err as { status?: number }).status)
            : 0;
        if (status === 401) {
          await onAccessRevoked('heartbeat_unauthorized');
          return;
        }
        // Transient network errors — ignore.
      }
      await ensureSse();
      // Quel que soit l'écran affiché, les pointages gardés partent dès que le réseau revient.
      await syncOfflineVerifications().catch(() => undefined);
    };

    void (async () => {
      await ensureSse();
      if (!active) return;
      // Lancé même avant la configuration : une borne neuve doit signaler sa présence sans redémarrage.
      timer = setInterval(() => void tick(), KIOSK_HEARTBEAT_MS);
      await tick();
    })();

    const sessionSub = DeviceEventEmitter.addListener(
      KIOSK_SESSION_CHANGED,
      (payload: { provisioned?: boolean }) => {
        if (payload?.provisioned) {
          void tick();
        } else {
          stopSse();
        }
      },
    );

    const revokedSub = DeviceEventEmitter.addListener(KIOSK_ACCESS_REVOKED, () => {
      router.replace('/');
    });

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      sessionSub.remove();
      revokedSub.remove();
      stopSse();
    };
  }, [router]);

  // En cas d'échec de chargement, la borne s'ouvre avec la police du système.
  if (!fontsLoaded && !fontsError) return null;

  return (
    <AppErrorBoundary>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }} />
      </SafeAreaProvider>
    </AppErrorBoundary>
  );
}
