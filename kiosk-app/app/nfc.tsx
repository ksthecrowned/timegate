import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as Speech from "expo-speech";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  createKioskIdempotencyKey,
  getCooldownState,
  getProvisionState,
  getVerificationUserMessage,
  readNfcBadge,
  recordFailure,
  recordSuccess,
  verifyNfcBadge,
  getKioskFeatures,
  getVerifyFailureLimit,
  shouldQueueLivePunch,
  type ErrorCategory,
} from "../lib/timegate";
import { enqueueOfflineNfcVerification } from "../lib/offline-verify-queue";
import { PunchModeHeader } from "../components/shared/PunchModeHeader";
import { colors, Radius, Spacing } from "../theme/colors";

type NfcState = "idle" | "reading" | "verifying" | "success" | "error";

const PULSE_DURATION_MS = 1200;
const READING_PULSE_DURATION_MS = 400;
const READ_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 2500;
const READER_OFF_RETRY_MS = 15_000;
const SUCCESS_REDIRECT_SECONDS = 2;

function speakMessage(message: string, useFallback = false) {
  const text = message.trim();
  if (!text) return;
  const language = useFallback ? undefined : "fr-FR";
  Speech.speak(text, {
    language,
    rate: 0.96,
    pitch: 1,
    onError: () => {
      if (!useFallback) {
        speakMessage(text, true);
      }
    },
  });
}

export default function NfcScreen() {
  const router = useRouter();
  const [nfcState, setNfcState] = useState<NfcState>("idle");
  const [statusMessage, setStatusMessage] = useState(
    "Lecteur NFC prêt — patientez...",
  );
  const [statusVariant, setStatusVariant] =
    useState<ErrorCategory | "success" | "info">("info");
  const [attempts, setAttempts] = useState(0);
  const [notRecorded, setNotRecorded] = useState(false);
  const mountedRef = useRef(true);
  const [provisioned, setProvisioned] = useState(true);
  const [cooldownHint, setCooldownHint] = useState<string | null>(null);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(0.6)).current;
  const readInFlight = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPulse = useCallback(() => {
    scaleAnim.stopAnimation();
    opacityAnim.stopAnimation();
    scaleAnim.setValue(1);
    opacityAnim.setValue(0.6);
  }, [scaleAnim, opacityAnim]);

  const startPulse = useCallback(
    (durationMs: number) => {
      stopPulse();
      Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(scaleAnim, {
              toValue: 1.12,
              duration: durationMs,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(scaleAnim, {
              toValue: 1,
              duration: durationMs,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(opacityAnim, {
              toValue: 1,
              duration: durationMs,
              useNativeDriver: true,
            }),
            Animated.timing(opacityAnim, {
              toValue: 0.6,
              duration: durationMs,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ).start();
    },
    [opacityAnim, scaleAnim, stopPulse],
  );

  const clearTimers = useCallback(() => {
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    if (redirectTimer.current) {
      clearTimeout(redirectTimer.current);
      redirectTimer.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      stopPulse();
    };
  }, [clearTimers, stopPulse]);

  // Provisioning + cooldown check on mount.
  useEffect(() => {
    void (async () => {
      const state = await getProvisionState();
      if (!state.hasToken) {
        setProvisioned(false);
        setNfcState("error");
        setStatusVariant("error");
        setStatusMessage(
          "Appareil non configuré. Revenez à l'accueil pour le configurer.",
        );
        return;
      }
      const cooldown = getCooldownState();
      if (cooldown.active) {
        const secs = Math.ceil(cooldown.msLeft / 1000);
        setCooldownHint(`Trop de tentatives. Réessayez dans ${secs}s.`);
        setNfcState("error");
        setStatusVariant("error");
        setStatusMessage(`Trop de tentatives. Réessayez dans ${secs}s.`);
        redirectTimer.current = setTimeout(() => {
          setCooldownHint(null);
          setAttempts(0);
          setNfcState("idle");
        }, cooldown.msLeft);
      }
    })();
  }, [router]);

  // Pulse animation follows the state.
  useEffect(() => {
    if (nfcState === "idle") startPulse(PULSE_DURATION_MS);
    else if (nfcState === "reading") startPulse(READING_PULSE_DURATION_MS);
    else stopPulse();
  }, [nfcState, startPulse, stopPulse]);

  /** Badge présenté mais refusé : seul cas qui compte comme un essai. */
  const showRefusal = useCallback((message: string) => {
    const limit = getVerifyFailureLimit();
    const verdict = recordFailure("nfc");
    setNfcState("error");
    setStatusVariant("error");
    if (verdict.locked) {
      const secs = Math.ceil(verdict.cooldownMsLeft / 1000);
      setAttempts(limit);
      setStatusMessage(`Trop d'essais. Réessayez dans ${secs} secondes.`);
      speakMessage("Trop d'essais. Veuillez patienter.");
      redirectTimer.current = setTimeout(() => {
        setAttempts(0);
        setNfcState("idle");
      }, verdict.cooldownMsLeft);
      return;
    }
    setAttempts((count) => count + 1);
    setStatusMessage(message);
    speakMessage(message);
    retryTimer.current = setTimeout(() => setNfcState("idle"), RETRY_DELAY_MS);
  }, []);

  const runVerify = useCallback(
    async (uid: string) => {
      setNfcState("verifying");
      setStatusVariant("info");
      setStatusMessage("Vérification du badge...");
      const attempt = { id: createKioskIdempotencyKey("verify-nfc"), capturedAt: new Date() };
      const finish = (message: string, variant: "success" | "info" | "warn", seconds: number) => {
        setNfcState("success");
        setStatusVariant(variant);
        setStatusMessage(message);
        speakMessage(message);
        redirectTimer.current = setTimeout(() => router.replace("/"), seconds * 1000);
      };
      try {
        const result = await verifyNfcBadge(uid, { idempotencyKey: attempt.id });
        if (!mountedRef.current) return;
        if (!result.success) {
          showRefusal("Badge non reconnu. Réessayez.");
          return;
        }
        recordSuccess();
        setAttempts(0);
        const recorded = result.recorded !== false;
        setNotRecorded(!recorded);
        finish(
          result.message?.trim() || "Pointage enregistré",
          recorded ? "success" : "warn",
          recorded ? SUCCESS_REDIRECT_SECONDS : 4,
        );
      } catch (error) {
        const features = await getKioskFeatures();
        if (shouldQueueLivePunch(error) && features.allowOfflineSync !== false) {
          await enqueueOfflineNfcVerification(uid, attempt);
          if (!mountedRef.current) return;
          finish(
            "Pas de réseau. Votre passage est gardé, il partira dès que le réseau revient.",
            "info",
            4,
          );
          return;
        }
        if (!mountedRef.current) return;
        const status = (error as { status?: number }).status;
        const message = getVerificationUserMessage(error, features);
        if (status === 400) {
          showRefusal(message);
          return;
        }
        // Panne ou réglage : la personne n'y est pour rien, l'essai ne compte pas.
        setNfcState("error");
        setStatusVariant("warn");
        setStatusMessage(message);
        speakMessage(message);
        retryTimer.current = setTimeout(() => setNfcState("idle"), RETRY_DELAY_MS * 2);
      }
    },
    [router, showRefusal],
  );

  const runRead = useCallback(async () => {
    if (readInFlight.current) return;
    if (nfcState !== "idle") return;
    readInFlight.current = true;
    setNfcState("reading");
    setStatusVariant("info");
    setStatusMessage("Approchez votre badge du lecteur.");
    try {
      const uid = await readNfcBadge(READ_TIMEOUT_MS);
      if (!mountedRef.current) return;
      await runVerify(uid);
    } catch (error) {
      if (!mountedRef.current) return;
      const code = error instanceof Error ? error.message : "";
      if (code === "NFC_DISABLED" || code === "NFC_UNSUPPORTED") {
        setNfcState("error");
        setStatusVariant("warn");
        setStatusMessage(getVerificationUserMessage(error));
        retryTimer.current = setTimeout(() => setNfcState("idle"), READER_OFF_RETRY_MS);
      } else if (code === "NFC_TIMEOUT" || code === "NFC_CANCELLED") {
        // Personne n'a présenté de badge : on continue d'attendre, ce n'est pas un échec.
        retryTimer.current = setTimeout(() => setNfcState("idle"), 300);
      } else {
        setNfcState("error");
        setStatusVariant("warn");
        setStatusMessage("Badge mal lu. Approchez-le de nouveau.");
        retryTimer.current = setTimeout(() => setNfcState("idle"), RETRY_DELAY_MS);
      }
    } finally {
      readInFlight.current = false;
    }
  }, [nfcState, runVerify]);

  // Auto-start reading on mount (and after each error retry).
  useEffect(() => {
    if (!provisioned) return;
    if (cooldownHint) return;
    if (nfcState === "idle") {
      void runRead();
    }
  }, [cooldownHint, nfcState, provisioned, runRead]);

  const handleCancel = useCallback(() => {
    clearTimers();
    stopPulse();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [clearTimers, router, stopPulse]);

  if (!provisioned) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.center}>
          <Ionicons name="alert-circle" size={56} color={colors.error} />
          <Text style={styles.title}>Appareil non configuré</Text>
          <Text style={styles.sub}>{statusMessage}</Text>
          <Pressable
            style={({ pressed }) => [
              styles.actionBtn,
              pressed && styles.actionBtnPressed,
            ]}
            onPress={handleCancel}
          >
            <Text style={styles.actionBtnText}>Retour à l'accueil</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const iconName =
    nfcState === "verifying"
      ? "sync"
      : nfcState === "success"
        ? "checkmark-circle"
        : nfcState === "error"
          ? "close-circle"
          : "card-outline";

  const iconWrapVariant =
    nfcState === "success"
      ? styles.iconWrapSuccess
      : nfcState === "error"
        ? styles.iconWrapError
        : nfcState === "verifying"
          ? styles.iconWrapVerifying
          : null;

  const isPulsing = nfcState === "idle" || nfcState === "reading";

  const bannerVariant =
    statusVariant === "success"
      ? "success"
      : statusVariant === "warn"
        ? "warn"
        : statusVariant === "error"
          ? "error"
          : "info";

  return (
    <SafeAreaView style={styles.root}>
      <PunchModeHeader
        title="Pointage NFC"
        bannerMessage={statusMessage}
        bannerVariant={bannerVariant}
        onBack={handleCancel}
      />

      <View style={styles.stage}>
        <Animated.View
          style={[
            styles.iconWrap,
            iconWrapVariant,
            {
              transform: [{ scale: isPulsing ? scaleAnim : 1 }],
              opacity: nfcState === "verifying" ? 0.85 : isPulsing ? opacityAnim : 1,
            },
          ]}
        >
          {nfcState === "verifying" ? (
            <ActivityIndicator size="large" color="#FFF" />
          ) : (
            <Ionicons name={iconName} size={92} color="#FFF" />
          )}
        </Animated.View>

        <Text style={styles.stageTitle}>
          {nfcState === "idle"
            ? "Approchez votre badge"
            : nfcState === "reading"
              ? "Lecture en cours..."
              : nfcState === "verifying"
                ? "Vérification du badge..."
                : nfcState === "success"
                  ? notRecorded
                    ? "Pointage non enregistré"
                    : statusVariant === "info"
                      ? "Passage gardé"
                      : "Pointage enregistré"
                  : "Échec de la lecture"}
        </Text>
      </View>

      <View style={styles.footer}>
        <View style={styles.attemptsRow}>
          {Array.from({ length: getVerifyFailureLimit() }, (_, i) => i).map((i) => (
            <View
              key={i}
              style={[
                styles.attemptDot,
                i < attempts && styles.attemptDotActive,
              ]}
            />
          ))}
          <Text style={styles.attemptLabel}>
            {attempts}/{getVerifyFailureLimit()} essai
            {attempts > 1 ? "s" : ""}
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgDeep },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing[6],
    gap: Spacing[3],
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  sub: {
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 21,
    fontSize: 14,
  },
  stage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing[6],
    gap: Spacing[4],
  },
  iconWrap: {
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 4,
    borderColor: colors.azurLight,
    backgroundColor: "rgba(18, 115, 235, 0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing[3],
  },
  iconWrapVerifying: {
    borderColor: colors.azur,
    backgroundColor: "rgba(18, 115, 235, 0.3)",
  },
  iconWrapSuccess: {
    borderColor: colors.success,
    backgroundColor: "rgba(16, 185, 129, 0.3)",
  },
  iconWrapError: {
    borderColor: colors.error,
    backgroundColor: "rgba(239, 68, 68, 0.3)",
  },
  stageTitle: {
    color: colors.text,
    fontSize: 26,
    fontWeight: "700",
    textAlign: "center",
    letterSpacing: -0.3,
  },
  stageSub: {
    color: colors.textSecondary,
    fontSize: 15,
    textAlign: "center",
    lineHeight: 21,
  },
  footer: {
    paddingHorizontal: Spacing[4],
    paddingBottom: Spacing[4],
    gap: Spacing[3],
  },
  attemptsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing[2],
  },
  attemptDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    backgroundColor: "transparent",
  },
  attemptDotActive: {
    backgroundColor: colors.error,
    borderColor: colors.error,
  },
  attemptLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    marginLeft: Spacing[2],
    fontWeight: "600",
  },
  actionBtn: {
    marginTop: Spacing[4],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radius.pill,
    backgroundColor: colors.azur,
    paddingHorizontal: Spacing[6],
    paddingVertical: Spacing[3],
  },
  actionBtnPressed: { opacity: 0.92 },
  actionBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
