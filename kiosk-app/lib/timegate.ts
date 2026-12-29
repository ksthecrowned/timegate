import * as SecureStore from "expo-secure-store";

function resolveApiBase(): string {
  const raw =
    process.env.EXPO_PUBLIC_TIMEGATE_API_URL?.trim() ||
    "http://localhost:4001/api/v1";
  const withoutTrailingSlash = raw.replace(/\/$/, "");
  return withoutTrailingSlash.endsWith("/v1")
    ? withoutTrailingSlash
    : `${withoutTrailingSlash}/v1`;
}

const API_BASE = resolveApiBase();
export { API_BASE };
const LIFETIME_TOKEN_KEY = "timegate_mobile_lifetime_token";
const DEVICE_ID_KEY = "timegate_mobile_device_id";
const DEVICE_NAME_KEY = "timegate_mobile_device_name";
const KIOSK_FEATURES_KEY = "timegate_mobile_kiosk_features";

/** Le serveur n'a pas répondu : coupure, ou réseau trop lent. */
export class KioskNetworkError extends Error {
  constructor(message = "Pas de réseau. Réessayez dans un instant.") {
    super(message);
    this.name = "KioskNetworkError";
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

/** Sans délai maximum, une borne sur un réseau lent reste bloquée sur l'écran d'attente. */
export async function kioskFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new KioskNetworkError(
      controller.signal.aborted ? "Réseau trop lent. Réessayez dans un instant." : undefined,
    );
  } finally {
    clearTimeout(timer);
  }
}

/** Accès retiré par un administrateur : retour à l'écran de configuration, où qu'on soit. */
async function handleUnauthorized(): Promise<void> {
  const { forceKioskLogout } = await import("./kiosk-sse");
  await forceKioskLogout("unauthorized");
}

// Dernière configuration reçue du serveur, gardée pour les démarrages sans réseau.
const DEFAULT_FEATURES: KioskFeatures = {
  faceEnabled: true,
  nfcEnabled: false,
  qrEnabled: false,
  pinEnabled: false,
  pinFailureThreshold: 3,
  pinFailureCooldownSeconds: 30,
  allowOfflineSync: true,
};

export type KioskFeatures = {
  faceEnabled: boolean;
  nfcEnabled: boolean;
  qrEnabled: boolean;
  /** Au moins un employé a un code PIN. */
  pinEnabled: boolean;
  pinFailureThreshold: number;
  pinFailureCooldownSeconds: number;
  /** Réglage de l'entreprise : garder les pointages faits pendant une coupure. */
  allowOfflineSync?: boolean;
};

export function getKioskFeatures(): Promise<KioskFeatures> {
  return SecureStore.getItemAsync(KIOSK_FEATURES_KEY).then((value) => {
    if (value) {
      try {
        const parsed = JSON.parse(value);
        const merged = { ...DEFAULT_FEATURES, ...parsed };
        applyFeatureRuntime(merged);
        return merged;
      } catch {
        return DEFAULT_FEATURES;
      }
    }
    return DEFAULT_FEATURES;
  });
}

export function setKioskFeatures(features: KioskFeatures): Promise<void> {
  applyFeatureRuntime(features);
  return SecureStore.setItemAsync(KIOSK_FEATURES_KEY, JSON.stringify(features));
}

export async function fetchKioskConfig(): Promise<KioskFeatures | null> {
  const token = await getLifetimeToken();
  if (!token) return null;
  const res = await kioskFetch(`${API_BASE}/auth/kiosk/config`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    await handleUnauthorized();
    return null;
  }
  if (!res.ok) return null;
  const json = (await res.json()) as { features?: KioskFeatures };
  if (!json.features) return null;
  const merged = { ...DEFAULT_FEATURES, ...json.features };
  await setKioskFeatures(merged);
  return merged;
}

// ---------------------------------------------------------------------------
// Failure tracking
// After VERIFY_FAILURE_LIMIT consecutive failures on the SAME mode, the
// kiosk triggers a VERIFY_COOLDOWN_MS cooldown during which that mode
// remains blocked. A success or a mode change resets the counter.
// ---------------------------------------------------------------------------

export type AttemptKey = "face" | "nfc" | "qr" | "pin";

export const VERIFY_FAILURE_LIMIT = 3;
export const VERIFY_COOLDOWN_MS = 30_000;

let configuredFailureLimit = VERIFY_FAILURE_LIMIT;
let configuredCooldownMs = VERIFY_COOLDOWN_MS;

export function getVerifyFailureLimit(): number {
  return configuredFailureLimit;
}

export function getVerifyCooldownMs(): number {
  return configuredCooldownMs;
}

function applyFeatureRuntime(features: KioskFeatures) {
  configuredFailureLimit = features.pinFailureThreshold;
  configuredCooldownMs = features.pinFailureCooldownSeconds * 1000;
}

let failureCount = 0;
let cooldownUntil = 0;
let lastMode: AttemptKey | null = null;

export function recordFailure(
  mode: AttemptKey,
): { locked: boolean; cooldownMsLeft: number } {
  // La pause est finie : on repart de zéro, sinon le premier raté rebloquerait la borne.
  if (lastMode !== mode || (cooldownUntil > 0 && Date.now() >= cooldownUntil)) {
    cooldownUntil = 0;
    failureCount = 0;
    lastMode = mode;
  }
  failureCount += 1;
  if (failureCount >= getVerifyFailureLimit()) {
    cooldownUntil = Date.now() + getVerifyCooldownMs();
    return { locked: true, cooldownMsLeft: getVerifyCooldownMs() };
  }
  return { locked: false, cooldownMsLeft: 0 };
}

export function recordSuccess(): void {
  failureCount = 0;
  lastMode = null;
  cooldownUntil = 0;
}

export function getCooldownState(): {
  active: boolean;
  msLeft: number;
  mode: AttemptKey | null;
} {
  const msLeft = Math.max(0, cooldownUntil - Date.now());
  return { active: msLeft > 0, msLeft, mode: lastMode };
}

export function getTimeGateApiBase(): string {
  return API_BASE;
}

function kioskLog(
  level: "log" | "warn" | "error",
  message: string,
  meta?: Record<string, unknown>,
) {
  if (!__DEV__) return;
  const payload = meta ? ` ${JSON.stringify(meta)}` : "";
  // eslint-disable-next-line no-console
  console[level](`[TimeGateKiosk] ${message}${payload}`);
}

function formatVerifyDisplayMessage(
  base: string,
  extra?: {
    eventStatus?: string | null;
    reviewReason?: { code: string; label: string } | null;
    location?: {
      id: string;
      name: string;
      type: string;
      clientLabel: string | null;
    } | null;
  },
): string {
  // Le serveur sépare par « | », que la voix lirait tel quel.
  const parts = [base.replace(/[.!]?\s*\|\s*/g, ". ")];
  if (extra?.location?.name) {
    const loc = extra.location.clientLabel
      ? `${extra.location.name} (${extra.location.clientLabel})`
      : extra.location.name;
    parts.push(`Site : ${loc}`);
  }
  if (extra?.eventStatus === "REVIEW_REQUIRED") {
    parts.push(extra.reviewReason?.label ?? "Validation manager requise");
  }
  return parts.filter(Boolean).join(" · ");
}

export type VerifyFaceResult = {
  /** Faux : personne reconnue, mais rien n'a été enregistré (trop tôt, déjà parti…). */
  recorded?: boolean;
  success: boolean;
  confidence: number | null;
  message: string;
  employeeName: string | null;
  offlineSync?: boolean;
  capturedAt?: string | null;
  eventStatus?: string | null;
  reviewReason?: { code: string; label: string } | null;
  location?: {
    id: string;
    name: string;
    type: string;
    clientLabel: string | null;
  } | null;
};

type VerifyFaceOptions = {
  offlineSync?: boolean;
  capturedAt?: string;
  idempotencyKey?: string;
};

export type ProvisionInput = {
  operatorToken: string;
  kioskId?: string;
  branchId: string;
  deviceName?: string;
  location?: string;
};

export type ProvisionState = {
  hasToken: boolean;
  deviceName: string | null;
};

export type TimeGateBranch = {
  id: string;
  name: string;
  address: string | null;
  timezone: string | null;
};

export type TimeGateKiosk = {
  id: string;
  name: string;
  branchId: string;
  location: string | null;
  status: "ONLINE" | "OFFLINE";
};

class KioskApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parseErrorBody(res: Response): Promise<string> {
  const text = await res.text();
  if (!text) {
    return `HTTP ${res.status}`;
  }
  try {
    const json = JSON.parse(text) as { message?: string | string[] };
    if (Array.isArray(json.message)) {
      return json.message.join(", ");
    }
    if (typeof json.message === "string") {
      return json.message;
    }
  } catch {
    // Keep raw text
  }
  return text;
}

export type KioskCompany = { id: string; name: string };

/** Même e-mail et même mot de passe dans plusieurs entreprises : l'opérateur choisit. */
export class CompanyChoiceError extends Error {
  constructor(readonly companies: KioskCompany[]) {
    super("Choisissez l'entreprise");
  }
}

export async function bootstrapOperator(
  email: string,
  password: string,
  companyId?: string,
): Promise<{
  operatorToken: string;
  branches: TimeGateBranch[];
}> {
  const res = await kioskFetch(`${API_BASE}/auth/kiosk/bootstrap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      companyId,
    }),
  });
  if (!res.ok) {
    if (res.status === 409) {
      const body = (await res.clone().json().catch(() => null)) as { companies?: KioskCompany[] } | null;
      if (body?.companies?.length) throw new CompanyChoiceError(body.companies);
    }
    const message = await parseErrorBody(res);
    throw new KioskApiError(`Connexion impossible : ${message}`, res.status);
  }
  const json = (await res.json()) as {
    operator_token?: string;
    branches?: TimeGateBranch[];
  };
  if (!json.operator_token) {
    throw new Error(
      "Connexion incomplète. Réessayez.",
    );
  }
  const branches = Array.isArray(json.branches) ? json.branches : [];
  return {
    operatorToken: json.operator_token,
    branches,
  };
}

export async function fetchKiosksForBranch(
  operatorToken: string,
  branchId: string,
): Promise<TimeGateKiosk[]> {
  const url = `${API_BASE}/kiosks?branchId=${encodeURIComponent(branchId)}&page=1&limit=100`;
  const res = await kioskFetch(url, {
    headers: { Authorization: `Bearer ${operatorToken}` },
  });
  if (!res.ok) {
    const message = await parseErrorBody(res);
    throw new KioskApiError(
      `Impossible de charger les bornes : ${message}`,
      res.status,
    );
  }
  const json = (await res.json()) as { data?: TimeGateKiosk[] };
  return Array.isArray(json.data) ? json.data : [];
}

export async function getLifetimeToken(): Promise<string | null> {
  return SecureStore.getItemAsync(LIFETIME_TOKEN_KEY);
}

export async function clearProvisioning(): Promise<void> {
  await SecureStore.deleteItemAsync(LIFETIME_TOKEN_KEY);
  await SecureStore.deleteItemAsync(DEVICE_ID_KEY);
  await SecureStore.deleteItemAsync(DEVICE_NAME_KEY);
  await SecureStore.deleteItemAsync(KIOSK_FEATURES_KEY);
  const { clearQrChallengeSecret } = await import("./qr-challenge");
  await clearQrChallengeSecret();
  const { emitKioskSessionChanged } = await import("./kiosk-sse");
  emitKioskSessionChanged(false);
}

export type KioskDetails = {
  id: string | null;
  name: string | null;
  apiBase: string;
};

export async function getStoredKioskDetails(): Promise<KioskDetails> {
  const [id, name] = await Promise.all([
    SecureStore.getItemAsync(DEVICE_ID_KEY),
    SecureStore.getItemAsync(DEVICE_NAME_KEY),
  ]);
  return {
    id: id?.trim() || null,
    name: name?.trim() || null,
    apiBase: getTimeGateApiBase(),
  };
}

export async function getProvisionState(): Promise<ProvisionState> {
  const [token, deviceName] = await Promise.all([
    getLifetimeToken(),
    SecureStore.getItemAsync(DEVICE_NAME_KEY),
  ]);
  return { hasToken: Boolean(token), deviceName };
}

export async function provisionKiosk(
  input: ProvisionInput,
): Promise<ProvisionState> {
  const res = await kioskFetch(`${API_BASE}/auth/kiosk/provision`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.operatorToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      branchId: input.branchId.trim(),
      ...(input.kioskId?.trim() ? { kioskId: input.kioskId.trim() } : {}),
      ...(input.deviceName?.trim()
        ? { deviceName: input.deviceName.trim() }
        : {}),
      ...(input.location?.trim() ? { location: input.location.trim() } : {}),
    }),
  });
  if (!res.ok) {
    const message = await parseErrorBody(res);
    throw new KioskApiError(message, res.status);
  }
  const json = (await res.json()) as {
    lifetime_token: string;
    kiosk?: { id?: string; name?: string };
    features?: KioskFeatures;
    qrChallengeSecret?: string;
  };
  if (!json.lifetime_token) {
    throw new Error("Configuration incomplète. Réessayez.");
  }
  const deviceName = json.kiosk?.name?.trim() || null;
  const deviceId = json.kiosk?.id?.trim() || null;
  await SecureStore.setItemAsync(LIFETIME_TOKEN_KEY, json.lifetime_token);
  if (deviceId) await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
  if (deviceName) await SecureStore.setItemAsync(DEVICE_NAME_KEY, deviceName);
  if (json.features) {
    await setKioskFeatures({ ...DEFAULT_FEATURES, ...json.features });
  }
  if (json.qrChallengeSecret) {
    const { storeQrChallengeSecret } = await import("./qr-challenge");
    await storeQrChallengeSecret(json.qrChallengeSecret);
  }
  const { emitKioskSessionChanged } = await import("./kiosk-sse");
  emitKioskSessionChanged(true);
  return { hasToken: true, deviceName };
}

/** Keeps kiosk ONLINE on dashboard while the app is open (lifetime token). */
export async function sendKioskHeartbeat(): Promise<void> {
  const token = await getLifetimeToken();
  if (!token) return;
  const res = await kioskFetch(`${API_BASE}/auth/kiosk/heartbeat`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    await clearProvisioning();
    throw new KioskApiError(
      "Session expirée. Un administrateur doit réinitialiser les accès, puis reconfigurer la borne.",
      401,
    );
  }
  if (!res.ok) {
    const message = await parseErrorBody(res);
    throw new KioskApiError(message, res.status);
  }
}

/** React Native multipart upload (Blob + fetch(file://) fails on Android). */
type ReactNativeFormDataFile = {
  uri: string;
  name: string;
  type: string;
};

function toUploadablePhotoUri(photoUri: string): string {
  const trimmed = photoUri.trim();
  if (trimmed.startsWith("file://") || trimmed.startsWith("content://")) {
    return trimmed;
  }
  return `file://${trimmed}`;
}

function buildPhotoUploadPart(photoUri: string): ReactNativeFormDataFile {
  const uri = toUploadablePhotoUri(photoUri);
  const isPng = uri.toLowerCase().includes(".png");
  return {
    uri,
    name: isPng ? "capture.png" : "capture.jpg",
    type: isPng ? "image/png" : "image/jpeg",
  };
}

export function isLikelyNetworkError(error: unknown): boolean {
  if (error instanceof KioskNetworkError) return true;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes("network request failed") ||
    msg.includes("failed to fetch") ||
    msg.includes("aborterror")
  );
}

/** Pas de réseau, réponse trop lente ou borne à reconfigurer : le pointage attend, il n'est pas refusé. */
export function shouldKeepForLater(error: unknown): boolean {
  if (isLikelyNetworkError(error)) return true;
  if (error instanceof KioskApiError) return error.status === 401 || error.status === 408;
  const msg = error instanceof Error ? error.message.toLowerCase() : "";
  return msg.includes("trop longue") || msg.includes("timeout") || msg.includes("non configur");
}

/** Pointage en direct : à garder dans la file plutôt qu'à refuser (coupure, ou serveur qui redémarre). */
export function shouldQueueLivePunch(error: unknown): boolean {
  if (isLikelyNetworkError(error)) return true;
  return (
    error instanceof KioskApiError &&
    [502, 503, 504].includes(error.status) &&
    !isFaceEngineUnavailableError(error)
  );
}

export function isRetryableVerificationError(error: unknown): boolean {
  if (isLikelyNetworkError(error)) return true;
  if (error instanceof KioskApiError) {
    return error.status >= 500 || error.status === 429;
  }
  return false;
}

/**
 * Catégorise une erreur pour l'UI (couleur + ton).
 * "error"   → rouge, bloquant
 * "warn"    → orange, attention requise
 * "info"    → bleu, neutre
 * "success" → vert (rare pour une erreur, mais utilisé côté UI)
 */
export type ErrorCategory = "error" | "warn" | "info";

export function classifyError(error: unknown): ErrorCategory {
  if (error instanceof KioskApiError) {
    if (error.status === 401) return "warn";
    if (error.status === 403) return "warn";
    if (error.status === 404) return "warn";
    if (error.status === 408) return "warn";
    if (error.status === 429) return "warn";
    if (error.status >= 500) return "error";
    return "error";
  }
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  if (isLikelyNetworkError(error)) return "warn";
  if (msg.includes("timeout") || msg.includes("verification trop longue")) {
    return "warn";
  }
  return "error";
}

export function isFaceEngineUnavailableError(error: unknown): boolean {
  const raw =
    error instanceof KioskApiError || error instanceof Error
      ? (error.message ?? "")
      : String(error);
  const msg = raw.toLowerCase();
  return (
    msg.includes("face engine") ||
    msg.includes("face_recognition") ||
    msg.includes("python introuvable") ||
    msg.includes("reconnaissance momentanément indisponible") ||
    msg.includes("reconnaissance momentanement indisponible")
  );
}

/** Spoken / UI hint listing other punch methods enabled on this kiosk. */
export function formatAlternateMethodsHint(
  features: Pick<KioskFeatures, "nfcEnabled" | "qrEnabled"> & { pinEnabled?: boolean },
): string {
  const alts: string[] = [];
  if (features.pinEnabled) alts.push("votre code PIN");
  if (features.nfcEnabled) alts.push("votre badge");
  if (features.qrEnabled) alts.push("le QR code");
  if (alts.length === 0) return "";
  if (alts.length === 1) return ` Vous pouvez utiliser ${alts[0]}.`;
  return ` Vous pouvez utiliser ${alts.slice(0, -1).join(", ")} ou ${alts[alts.length - 1]}.`;
}

export function getFaceUnavailableUserMessage(
  features?: Pick<KioskFeatures, "nfcEnabled" | "qrEnabled">,
): string {
  const base = "Service de reconnaissance momentanément indisponible.";
  const hint = features
    ? formatAlternateMethodsHint(features)
    : "";
  if (hint) return `${base}${hint}`;
  return `${base} Patientez quelques secondes puis réessayez.`;
}

export function getVerificationUserMessage(
  error: unknown,
  features?: Pick<KioskFeatures, "nfcEnabled" | "qrEnabled">,
): string {
  const raw =
    error instanceof KioskApiError || error instanceof Error
      ? (error.message ?? "")
      : String(error);
  const msg = raw.toLowerCase();

  // Engine feedback
  if (msg.includes("no face detected")) {
    return "Aucun visage détecté. Placez-vous face à la caméra, dans un endroit bien éclairé.";
  }
  if (msg.includes("multiple faces") || msg.includes("several faces")) {
    return "Plusieurs visages détectés. Une seule personne doit se présenter à la fois.";
  }
  if (isFaceEngineUnavailableError(error)) {
    return getFaceUnavailableUserMessage(features);
  }

  if (msg.includes("nfc_disabled")) {
    return "NFC désactivé. Activez-le dans les paramètres de l'appareil.";
  }
  if (msg.includes("nfc_timeout")) {
    return "Aucun badge détecté. Approchez votre badge du lecteur.";
  }
  if (msg.includes("nfc_unsupported")) {
    return "Cet appareil ne dispose pas de lecteur NFC.";
  }
  if (msg.includes("nfc_cancelled")) {
    return "Lecture du badge annulée.";
  }

  if (error instanceof KioskNetworkError) return error.message;

  // Timing
  if (msg.includes("timeout") || msg.includes("verification trop longue")) {
    return "Vérification trop longue. Vérifiez votre connexion réseau puis réessayez.";
  }

  // Network
  if (
    msg.includes("network request failed") ||
    msg.includes("failed to fetch")
  ) {
    return "Pas de réseau. Réessayez dans un instant.";
  }

  // Auth/provisioning
  if (msg.includes("non configurée") || msg.includes("missing bearer")) {
    return "Appareil non configuré. Contactez un administrateur pour configurer la borne.";
  }
  if (error instanceof KioskApiError) {
    if (error.status === 401) {
      return "Session expirée. Un administrateur doit réinitialiser les accès puis reconfigurer la borne.";
    }
    // Le serveur explique déjà le refus en français (borne désactivée, PIN bloqué 15 minutes…).
    const explained = raw.trim() && !/^(http \d|forbidden|not found|cannot |throttler|too many)/i.test(raw.trim());
    if (explained && [403, 404, 429].includes(error.status)) return raw.trim();
    if (error.status === 403) {
      return "Accès refusé. Vérifiez les droits de cet appareil auprès de votre administrateur.";
    }
    if (error.status === 404) {
      return "Ressource introuvable. Réessayez ou contactez un administrateur.";
    }
    if (error.status === 429) {
      return "Trop de tentatives. Patientez quelques secondes avant de réessayer.";
    }
    if (error.status >= 500) {
      // Prefer face-specific copy when the body already identified the engine.
      if (isFaceEngineUnavailableError(error)) {
        return getFaceUnavailableUserMessage(features);
      }
      return "Service temporairement indisponible. Réessayez dans quelques instants.";
    }
  }

  if (raw.trim()) {
    const trimmed = raw.trim();
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return "Vérification échouée. Veuillez réessayer.";
}

export function createKioskIdempotencyKey(prefix = "verify"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function verifyFacePhoto(
  photoUri: string,
  timeoutMs = 60000,
  options?: VerifyFaceOptions,
): Promise<VerifyFaceResult> {
  const startedAt = Date.now();
  kioskLog("log", "verifyFacePhoto started", { timeoutMs, apiBase: API_BASE });
  const token = await getLifetimeToken();
  if (!token) {
    kioskLog("warn", "verifyFacePhoto aborted: no lifetime token");
    throw new Error(
      "Borne non configurée. Terminez l'installation avant de pointer.",
    );
  }
  const photoPart = buildPhotoUploadPart(photoUri);
  kioskLog("log", "verifyFacePhoto payload", {
    uri: photoPart.uri,
    multipartName: photoPart.name,
    mime: photoPart.type,
  });
  const formData = new FormData();
  formData.append("photo", photoPart as unknown as Blob);
  if (options?.offlineSync) {
    formData.append("offlineSync", "1");
  }
  if (options?.capturedAt) {
    formData.append("capturedAt", options.capturedAt);
  }

  const res = await kioskFetch(
    `${API_BASE}/auth/kiosk/verify`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options?.idempotencyKey
          ? { "X-Idempotency-Key": options.idempotencyKey }
          : {}),
      },
      body: formData,
    },
    timeoutMs,
  );

  if (res.status === 401) await handleUnauthorized();

  if (!res.ok) {
    const message = await parseErrorBody(res);
    kioskLog("warn", "verifyFacePhoto API error", {
      status: res.status,
      elapsedMs: Date.now() - startedAt,
      message,
    });
    // Keep the raw API message so callers can detect face-engine failures.
    throw new KioskApiError(message, res.status);
  }

  const json = (await res.json()) as {
    success: boolean;
    recorded?: boolean;
    confidence?: number | null;
    message?: string;
    offlineSync?: boolean;
    capturedAt?: string | null;
    employee?: { firstName?: string; lastName?: string };
    eventStatus?: string | null;
    reviewReason?: { code: string; label: string } | null;
    location?: {
      id: string;
      name: string;
      type: string;
      clientLabel: string | null;
    } | null;
  };
  const employeeName =
    `${json.employee?.firstName ?? ""} ${json.employee?.lastName ?? ""}`.trim() ||
    null;
  const apiMessage = typeof json.message === "string" ? json.message : null;

  const result: VerifyFaceResult = {
    success: Boolean(json.success),
    recorded: json.recorded,
    confidence: typeof json.confidence === "number" ? json.confidence : null,
    employeeName,
    offlineSync: Boolean(json.offlineSync),
    capturedAt: typeof json.capturedAt === "string" ? json.capturedAt : null,
    eventStatus: json.eventStatus ?? null,
    reviewReason: json.reviewReason ?? null,
    location: json.location ?? null,
    message: formatVerifyDisplayMessage(
      apiMessage ??
        (json.success
          ? employeeName
            ? `Bienvenue ${employeeName}`
            : "Bienvenue"
          : "Identité non reconnue. Merci de réessayer."),
      {
        eventStatus: json.eventStatus,
        reviewReason: json.reviewReason,
        location: json.location,
      },
    ),
  };

  kioskLog("log", "verifyFacePhoto completed", {
    success: result.success,
    confidence: result.confidence,
    requestId: res.headers.get("x-request-id"),
    elapsedMs: Date.now() - startedAt,
  });
  return result;
}

export type PinEmployee = { id: string; name: string };

/** Employés qui ont un PIN et dont le nom commence par ce qui est tapé (2 lettres au moins). */
export async function searchPinEmployees(search: string): Promise<PinEmployee[]> {
  const token = await getLifetimeToken();
  if (!token) return [];
  const res = await kioskFetch(
    `${API_BASE}/auth/kiosk/pin-employees?search=${encodeURIComponent(search)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (res.status === 401) await handleUnauthorized();
  if (!res.ok) throw new KioskApiError(await parseErrorBody(res), res.status);
  const json = (await res.json()) as { employees?: PinEmployee[] };
  return json.employees ?? [];
}

export async function verifyKioskPin(
  employeeId: string,
  pin: string,
  options?: { idempotencyKey?: string },
): Promise<VerifyFaceResult> {
  const token = await getLifetimeToken();
  if (!token) {
    throw new Error(
      "Borne non configurée. Terminez l'installation avant de pointer.",
    );
  }
  const res = await kioskFetch(`${API_BASE}/auth/kiosk/verify-pin`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options?.idempotencyKey
        ? { "X-Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    body: JSON.stringify({ employeeId: employeeId.trim(), pin }),
  });
  if (res.status === 401) await handleUnauthorized();
  if (!res.ok) {
    const message = await parseErrorBody(res);
    throw new KioskApiError(
      getVerificationUserMessage(new KioskApiError(message, res.status)),
      res.status,
    );
  }
  const json = (await res.json()) as {
    success: boolean;
    recorded?: boolean;
    confidence?: number | null;
    message?: string;
    employee?: { firstName?: string; lastName?: string };
    eventStatus?: string | null;
    reviewReason?: { code: string; label: string } | null;
    location?: {
      id: string;
      name: string;
      type: string;
      clientLabel: string | null;
    } | null;
  };
  const employeeName =
    `${json.employee?.firstName ?? ""} ${json.employee?.lastName ?? ""}`.trim() ||
    null;
  return {
    success: Boolean(json.success),
    recorded: json.recorded,
    confidence: typeof json.confidence === "number" ? json.confidence : null,
    employeeName,
    offlineSync: false,
    capturedAt: null,
    eventStatus: json.eventStatus ?? null,
    reviewReason: json.reviewReason ?? null,
    location: json.location ?? null,
    message: formatVerifyDisplayMessage(
      json.message ??
        (json.success
          ? employeeName
            ? `Bienvenue ${employeeName}`
            : "Pointage enregistré"
          : "Code PIN incorrect. Réessayez."),
      {
        eventStatus: json.eventStatus,
        reviewReason: json.reviewReason,
        location: json.location,
      },
    ),
  };
}

// ---------------------------------------------------------------------------
// NFC badge verification
// ---------------------------------------------------------------------------

export type NfcVerifyResult = {
  /** Faux : personne reconnue, mais rien n'a été enregistré (trop tôt, déjà parti…). */
  recorded?: boolean;
  success: boolean;
  badgeUid: string;
  message: string;
  employeeName: string | null;
  eventStatus?: string | null;
  reviewReason?: { code: string; label: string } | null;
  location?: {
    id: string;
    name: string;
    type: string;
    clientLabel: string | null;
  } | null;
};

type NfcVerifyOptions = {
  idempotencyKey?: string;
  offlineSync?: boolean;
  capturedAt?: string;
};

export async function verifyNfcBadge(
  badgeUid: string,
  options?: NfcVerifyOptions,
): Promise<NfcVerifyResult> {
  const token = await getLifetimeToken();
  if (!token) {
    throw new Error(
      "Borne non configurée. Terminez l'installation avant de pointer.",
    );
  }
  const res = await kioskFetch(`${API_BASE}/auth/kiosk/verify-nfc`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options?.idempotencyKey
        ? { "X-Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    body: JSON.stringify({
      badgeUid: badgeUid.trim(),
      ...(options?.offlineSync ? { offlineSync: "1" } : {}),
      ...(options?.capturedAt ? { capturedAt: options.capturedAt } : {}),
    }),
  });
  if (res.status === 401) await handleUnauthorized();
  if (!res.ok) {
    const message = await parseErrorBody(res);
    throw new KioskApiError(
      getVerificationUserMessage(new KioskApiError(message, res.status)),
      res.status,
    );
  }
  const json = (await res.json()) as {
    success: boolean;
    recorded?: boolean;
    message?: string;
    employee?: { firstName?: string; lastName?: string };
    eventStatus?: string | null;
    reviewReason?: { code: string; label: string } | null;
    location?: {
      id: string;
      name: string;
      type: string;
      clientLabel: string | null;
    } | null;
  };
  const employeeName =
    `${json.employee?.firstName ?? ""} ${json.employee?.lastName ?? ""}`.trim() ||
    null;
  return {
    success: Boolean(json.success),
    recorded: json.recorded,
    badgeUid: badgeUid.trim(),
    message: formatVerifyDisplayMessage(
      json.message ??
        (json.success
          ? employeeName
            ? `Bienvenue ${employeeName}`
            : "Pointage enregistré"
          : "Badge non reconnu. Réessayez."),
      {
        eventStatus: json.eventStatus,
        reviewReason: json.reviewReason,
        location: json.location,
      },
    ),
    employeeName,
    eventStatus: json.eventStatus ?? null,
    reviewReason: json.reviewReason ?? null,
    location: json.location ?? null,
  };
}

/**
 * Reads a single NFC badge UID via the device NFC radio.
 *
 * Resolves with the badge UID (hex string). Rejects with KioskApiError:
 *   - "NFC_TIMEOUT"    (no badge presented within timeoutMs)
 *   - "NFC_CANCELLED"  (user cancelled)
 *   - "NFC_DISABLED"   (NFC radio off)
 *   - "NFC_UNSUPPORTED" (no NFC hardware)
 */
export async function readNfcBadge(timeoutMs = 10_000): Promise<string> {
  kioskLog("log", "readNfcBadge started", { timeoutMs });
  try {
    const { readNfcBadgeUid } = await import("./nfc-reader");
    const uid = await readNfcBadgeUid(timeoutMs);
    kioskLog("log", "readNfcBadge read", { uid });
    return uid;
  } catch (error) {
    const { NfcReaderError } = await import("./nfc-reader");
    if (error instanceof NfcReaderError) {
      kioskLog("warn", "readNfcBadge failed", { code: error.code, message: error.message });
      throw new KioskApiError(error.code, 0);
    }
    kioskLog("warn", "readNfcBadge failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
