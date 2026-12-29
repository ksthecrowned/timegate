import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Text, TextInput } from "../components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  createKioskIdempotencyKey,
  getProvisionState,
  searchPinEmployees,
  verifyKioskPin,
  classifyError,
  getVerificationUserMessage,
  isLikelyNetworkError,
  type ErrorCategory,
  type PinEmployee,
} from "../lib/timegate";
import { Brand } from "../components/shared/Brand";
import { MessageBox } from "../components/shared/MessageBox";
import { PrimaryButton } from "../components/shared/PrimaryButton";
import { colors, Radius, Spacing } from "../theme/colors";

const SUCCESS_REDIRECT_MS = 2500;
const IDLE_MS = 60_000;

export default function PinScreen() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<PinEmployee[] | null>(null);
  const [employee, setEmployee] = useState<PinEmployee | null>(null);
  const [pin, setPin] = useState("");
  /** Personne reconnue, pointage traité : retour à l'accueil pour le suivant. */
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [feedback, setFeedback] = useState<
    | { kind: "success" | "error" | "warn" | "info"; message: string }
    | null
  >(null);

  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Personne ne touche l'écran : retour à l'accueil, sans laisser de code affiché.
  useEffect(() => {
    if (loading) return;
    leaveTimer.current = setTimeout(
      () => router.replace("/"),
      finished ? (feedback?.kind === "success" ? SUCCESS_REDIRECT_MS : 5000) : IDLE_MS,
    );
    return () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    };
  }, [employee, feedback, finished, loading, pin, router, search]);

  useEffect(() => {
    setMatches(null);
    if (search.trim().length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      searchPinEmployees(search)
        .then((found) => {
          if (!current) return;
          setMatches(found);
          setFeedback(null);
        })
        .catch((e: unknown) => {
          if (current) showError(e);
        });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search]);

  function showError(e: unknown) {
    const kind: ErrorCategory = classifyError(e);
    setFeedback({
      kind,
      message: isLikelyNetworkError(e)
        ? "Pas de réseau. Le PIN a besoin d'une connexion : pointez avec le visage, il sera gardé."
        : getVerificationUserMessage(e),
    });
  }

  function changeEmployee() {
    setEmployee(null);
    setSearch("");
    setPin("");
    setFeedback(null);
  }

  async function onVerify() {
    if (!employee) return;
    setLoading(true);
    setFeedback(null);
    try {
      const state = await getProvisionState();
      if (!state.hasToken) {
        setFeedback({
          kind: "warn",
          message: "Appareil non configuré. Revenez à l'accueil pour le configurer.",
        });
        setLoading(false);
        return;
      }
      const result = await verifyKioskPin(employee.id, pin, {
        idempotencyKey: createKioskIdempotencyKey("verify-pin"),
      });
      setFeedback({
        kind: result.success && result.recorded !== false ? "success" : "warn",
        message: result.message,
      });
      if (result.success) {
        setFinished(true);
        Speech.speak(result.message || "Pointage enregistré.", {
          language: "fr-FR",
          onError: () => undefined,
        });
        setPin("");
      }
    } catch (e) {
      setPin("");
      showError(e);
    } finally {
      setLoading(false);
    }
  }

  const canSubmit = !loading && !finished && employee !== null && pin.length >= 4;

  return (
    <LinearGradient
      colors={[colors.bgTop, colors.bgBottom]}
      style={styles.root}
    >
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onPress={() => router.back()}
              style={styles.back}
              hitSlop={12}
            >
              <Ionicons
                name="chevron-back"
                size={22}
                color={colors.azurLight}
              />
              <Text style={styles.backText}>Retour</Text>
            </Pressable>

            <View style={{ marginBottom: Spacing[5] }}>
              <Brand subtitle="Code PIN" size="sm" />
            </View>

            <View style={styles.panel}>
              <Text style={styles.title}>
                {employee ? employee.name : "Quel est votre nom ?"}
              </Text>
              <Text style={styles.sub}>
                {employee
                  ? "Tapez votre code PIN."
                  : "Tapez les premières lettres, puis touchez votre nom."}
              </Text>

              {feedback ? (
                <MessageBox
                  variant={feedback.kind}
                  message={feedback.message}
                />
              ) : null}

              {employee === null ? (
                <>
                  <TextInput
                    style={[styles.input, styles.search]}
                    value={search}
                    onChangeText={setSearch}
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoFocus
                    placeholder="Votre nom"
                    placeholderTextColor={colors.textMuted}
                  />
                  {(matches ?? []).map((match) => (
                    <Pressable
                      key={match.id}
                      accessibilityRole="button"
                      onPress={() => {
                        setEmployee(match);
                        setFeedback(null);
                      }}
                      style={({ pressed }) => [
                        styles.match,
                        pressed && { backgroundColor: colors.surfaceMuted },
                      ]}
                    >
                      <Text style={styles.matchName}>{match.name}</Text>
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={colors.azurLight}
                      />
                    </Pressable>
                  ))}
                  {matches?.length === 0 ? (
                    <Text style={styles.sub}>
                      Aucun nom trouvé avec un code PIN. Voyez votre responsable.
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
              <Text style={styles.label}>Code PIN, de 4 à 6 chiffres</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, { flex: 1, paddingRight: 40 }]}
                  value={pin}
                  onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 6))}
                  autoFocus
                  keyboardType="number-pad"
                  secureTextEntry={!showPin}
                  placeholder="••••"
                  placeholderTextColor={colors.textMuted}
                />
                <Pressable
                  onPress={() => setShowPin((v) => !v)}
                  style={styles.eyeBtn}
                  hitSlop={8}
                >
                  <Ionicons
                    name={showPin ? "eye-off-outline" : "eye-outline"}
                    size={20}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>

              <PrimaryButton
                label={loading ? "Vérification..." : "Pointer"}
                onPress={() => void onVerify()}
                disabled={!canSubmit}
                loading={loading}
                trailingIcon="checkmark-circle-outline"
              />
                  <Pressable onPress={changeEmployee} hitSlop={8} style={styles.change}>
                    <Text style={styles.backText}>Ce n'est pas moi</Text>
                  </Pressable>
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1 },
  content: { padding: Spacing[5], gap: Spacing[4] },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing[1],
    marginBottom: Spacing[2],
  },
  backText: { color: colors.azurLight, fontWeight: "600" },
  panel: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: Spacing[5],
    gap: Spacing[2],
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.text,
    letterSpacing: -0.3,
  },
  sub: {
    color: colors.textSecondary,
    marginBottom: Spacing[2],
    lineHeight: 20,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    marginTop: Spacing[2],
  },
  input: {
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    color: colors.text,
    paddingHorizontal: Spacing[3],
    paddingVertical: Spacing[3],
    fontSize: 15,
  },
  search: { fontSize: 20, paddingVertical: Spacing[4] },
  match: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: Spacing[4],
    paddingVertical: Spacing[4],
  },
  matchName: { color: colors.text, fontSize: 18, fontWeight: "600", flex: 1 },
  change: { alignSelf: "center", paddingVertical: Spacing[2] },
  passwordRow: { position: "relative", justifyContent: "center" },
  eyeBtn: {
    position: "absolute",
    right: Spacing[3],
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
});
