import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";

import { employeeApi, getSessionUserId } from "@/lib/api";
import { onLogin } from "@/lib/authEvents";
import { getMeCached } from "@/lib/meCache";
import { resolveNotificationHref } from "@/lib/notificationDeepLink";
import {
  getPushPlatform,
  listenFcmForeground,
  registerForPushNotificationsAsync,
} from "@/lib/push";
import { isPushSynced, markPushSynced } from "@/lib/push-sync";

function dataFromNotification(
  content: Notifications.NotificationContent,
): Record<string, unknown> {
  const data = (content.data ?? {}) as Record<string, unknown>;
  return data;
}

export function PushNotificationSetup() {
  const router = useRouter();
  const syncingRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    let unsubFcm: (() => void) | null = null;

    const syncPushToken = async () => {
      if (syncingRef.current || !mounted) return;
      syncingRef.current = true;
      try {
        const userId = await getSessionUserId();
        if (!userId) return;
        const pushToken = await registerForPushNotificationsAsync();
        if (!pushToken) return;

        if (await isPushSynced(pushToken, userId)) return;

        await employeeApi.registerDevice({
          token: pushToken,
          platform: getPushPlatform(),
        });
        await markPushSynced(pushToken, userId);
      } catch {
        // Permissions refusées ou API indisponible — silencieux
      } finally {
        syncingRef.current = false;
      }
    };

    // Téléphone approuvé ou bloqué : le pointage s'ouvre ou se ferme sans relancer l'app.
    const applyDeviceDecision = (data: Record<string, unknown>) => {
      if ((data.notificationType ?? data.type) !== "DEVICE_DECISION") return;
      void getMeCached({ force: true }).catch(() => undefined);
    };

    const openFromData = (data: Record<string, unknown>) => {
      const href = resolveNotificationHref({
        type:
          (typeof data.notificationType === "string"
            ? data.notificationType
            : null) ??
          (typeof data.type === "string" ? data.type : null),
        data,
      });
      applyDeviceDecision(data);
      router.push(href as never);
    };

    void syncPushToken();

    void (async () => {
      unsubFcm = await listenFcmForeground(async (payload) => {
        applyDeviceDecision(payload.data ?? {});
        if (!payload.title) return;
        await Notifications.scheduleNotificationAsync({
          content: {
            title: payload.title,
            body: payload.body ?? "",
            data: payload.data ?? {},
            sound: true,
          },
          trigger: null,
        });
      });
    })();

    let lastOpenedId: string | null = null;
    const openOnce = (response: Notifications.NotificationResponse) => {
      const { identifier, content } = response.notification.request;
      if (identifier === lastOpenedId) return;
      lastOpenedId = identifier;
      openFromData(dataFromNotification(content));
      // Sinon la même notification se rouvre au prochain lancement.
      Notifications.clearLastNotificationResponse();
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      openOnce,
    );

    void Notifications.getLastNotificationResponseAsync().then((last) => {
      if (!last || !mounted) return;
      openOnce(last);
    });

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void syncPushToken();
      }
    });

    // Le composant est affiché avant la connexion : on enregistre le téléphone dès qu'elle réussit.
    const offLogin = onLogin(() => void syncPushToken());

    return () => {
      mounted = false;
      offLogin();
      sub.remove();
      responseSub.remove();
      unsubFcm?.();
    };
  }, [router]);

  return null;
}
