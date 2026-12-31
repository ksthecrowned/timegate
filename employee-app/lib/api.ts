import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { NativeModules } from "react-native";

import { dispatchLogin, dispatchLogout } from "./authEvents";
import * as Device from "expo-device";
import { getDeviceInstallId, setDeviceTrust } from "./deviceInstallId";
import { buildDeviceLabel } from "./deviceLabel";
import { getPushPlatform } from "./push";
import type { PlanningCalendarDay } from "./planning";
import type {
  AttendanceEventRow,
  BreakResumeStatus,
  CheckinRow,
  Colleague,
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
  EmployeeContractRow,
  HomeInsights,
  LeaveApplication,
  LeaveBalancesResponse,
  LeaveType,
  PaginatedResponse,
  PayrollLineSummary,
  PendingHrItem,
  Profile,
  PunchClaimRow,
  ShiftSwapRequest,
  TimesheetDayRow,
} from "./types";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const TOKEN_KEY = "auth_token";

const API_PORT = 4001;
const FALLBACK_API_URL = `https://timegate.onrender.com/api/v1`;

/**
 * LAN host of the machine serving the JS bundle.
 * Prefer SourceCode.scriptURL — expoConfig.extra is baked into the native
 * binary at build time and often has a stale IP.
 */
function resolveDevLanHost(): string | null {
  const scriptURL = NativeModules.SourceCode?.scriptURL as string | undefined;
  if (typeof scriptURL === "string" && scriptURL.length > 0) {
    const match = /https?:\/\/([^/:]+)(?::\d+)?/i.exec(scriptURL);
    const host = match?.[1]?.trim();
    if (host && host !== "localhost" && host !== "127.0.0.1" && host !== "10.0.2.2") {
      return host;
    }
  }

  const expoGo = Constants.expoGoConfig as { debuggerHost?: string } | null;
  const legacyManifest = (
    Constants as { manifest?: { debuggerHost?: string } | null }
  ).manifest;
  const hostUri =
    Constants.expoConfig?.hostUri ??
    expoGo?.debuggerHost ??
    legacyManifest?.debuggerHost ??
    null;
  if (!hostUri) return null;
  const host = hostUri.split(":")[0]?.trim();
  if (!host || host === "localhost" || host === "127.0.0.1") return null;
  return host;
}

function resolveApiUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) return envUrl.replace(/\/$/, "");

  if (__DEV__) {
    const lanHost = resolveDevLanHost();
    if (lanHost) return `http://${lanHost}:${API_PORT}/api/v1`;
    // Do NOT use expoConfig.extra.apiUrl here — it is embedded in the APK
    // and frequently out of date after network changes.
    return FALLBACK_API_URL;
  }

  const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string };
  if (extra.apiUrl) return extra.apiUrl.replace(/\/$/, "");
  return FALLBACK_API_URL;
}

const API_URL = resolveApiUrl();

if (__DEV__) {
  const scriptURL = NativeModules.SourceCode?.scriptURL as string | undefined;
  console.log(
    `[TimeGate] API_URL=${API_URL} scriptURL=${scriptURL ?? "n/a"}`,
  );
}

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------

export const storeToken = async (token: string): Promise<void> => {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
};

export const getToken = async (): Promise<string | null> => {
  return SecureStore.getItemAsync(TOKEN_KEY);
};

/** Identifiant du compte connecté, lu dans le jeton (disponible sans réseau). */
export const getSessionUserId = async (): Promise<string | null> => {
  const part = (await getToken())?.split(".")[1];
  if (!part) return null;
  try {
    const json = globalThis.atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const id = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
};

export const removeToken = async (): Promise<void> => {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
};

// ---------------------------------------------------------------------------
// ApiError + fetchApi
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  status: number;
  payload?: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

function extractMessage(payload: unknown, fallback: string): string {
  if (!payload) return fallback;
  if (typeof payload === "string") return payload;
  if (typeof payload === "object") {
    const p = payload as { message?: string | string[] };
    if (Array.isArray(p.message)) return p.message.join(", ");
    if (typeof p.message === "string") return p.message;
  }
  return fallback;
}

/** Au-delà, mieux vaut un message clair qu'un écran qui tourne sans fin. */
const REQUEST_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 90_000;
/** Connexion et mot de passe oublié : un 401 y parle des identifiants, pas de la session. */
const PUBLIC_ENDPOINT = /^\/auth\/(?!me)/;

export async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${API_URL}${endpoint}`;
  const isPublic = PUBLIC_ENDPOINT.test(endpoint);
  const token = isPublic ? null : await getToken();
  const isUpload = options.body instanceof FormData;

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    isUpload ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
  );
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...(isUpload ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      controller.signal.aborted
        ? "Le réseau est trop lent. Réessayez dans un instant."
        : "Pas de réseau. Vérifiez votre connexion et réessayez.",
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  // 401: token expired/invalid. Clear it and broadcast a logout.
  if (response.status === 401 && !isPublic) {
    await removeToken().catch(() => undefined);
    dispatchLogout();
    throw new ApiError("Session expirée. Veuillez vous reconnecter.", 401);
  }

  if (response.status >= 500) {
    throw new ApiError(
      "Service momentanément indisponible. Réessayez dans quelques minutes.",
      response.status,
    );
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const message = extractMessage(payload, `Demande refusée (${response.status}).`);
    throw new ApiError(message, response.status, payload);
  }

  // 204 No Content
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------
// High-level API helpers
// ---------------------------------------------------------------------------

function qs(query: Record<string, unknown> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export const employeeApi = {
  // ----- Auth -----
  identify: (email: string) =>
    fetchApi<{ nextStep: "PASSWORD" | "OTP_SETUP" | "CHECK_EMAIL" }>(
      "/auth/employee/identify",
      { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }) },
    ),

  login: async (credentials: { email: string; password: string }) => {
    const deviceInstallId = await getDeviceInstallId();
    const data = await fetchApi<{
      access_token?: string;
      token?: string;
      deviceTrust?: "TRUSTED" | "PENDING";
      employee?: Profile;
      user?: Profile;
    }>("/auth/employee/login", {
      method: "POST",
      body: JSON.stringify({
        email: credentials.email.trim().toLowerCase(),
        password: credentials.password,
        deviceInstallId,
        platform: getPushPlatform(),
        deviceLabel: buildDeviceLabel(Device),
      }),
    });
    const token = data.access_token ?? data.token;
    if (token) await storeToken(token);
    if (data.deviceTrust) await setDeviceTrust(data.deviceTrust);
    if (token) dispatchLogin();
    return { token, user: data.employee ?? data.user, deviceTrust: data.deviceTrust };
  },

  forgotPassword: (email: string) =>
    fetchApi<{ ok: true }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  verifyResetCode: (email: string, code: string) =>
    fetchApi<{ ok: true; resetToken: string; expiresIn: number }>(
      "/auth/verify-reset-code",
      {
        method: "POST",
        body: JSON.stringify({ email, code }),
      },
    ),

  resetPassword: (resetToken: string, newPassword: string) =>
    fetchApi<{ ok: true }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ resetToken, newPassword }),
    }),

  changePassword: async (currentPassword: string, newPassword: string) => {
    const data = await fetchApi<{ ok: true; access_token?: string }>("/auth/me/password", {
      method: "PATCH",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    // L'ancienne session s'arrête avec l'ancien mot de passe.
    if (data.access_token) await storeToken(data.access_token);
  },

  // ----- Profile -----
  getMe: () => fetchApi<Profile>("/employee/me"),

  updateProfile: (payload: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    email?: string;
    language?: string;
  }) =>
    fetchApi<Profile>("/employee/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // ----- Checkins / attendance events -----
  getCheckins: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<CheckinRow>>(`/employee/checkins${qs(query)}`),

  getAttendanceEvents: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<AttendanceEventRow>>(
      `/employee/attendance-events${qs(query)}`,
    ),

  createPunchClaim: (data: {
    workDate: string;
    type: string;
    reason: string;
  }) =>
    fetchApi<PunchClaimRow>("/employee/punch-claims", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getPunchClaims: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<PunchClaimRow>>(
      `/employee/punch-claims${qs(query)}`,
    ),

  getTimesheets: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<TimesheetDayRow>>(
      `/employee/timesheets${qs(query)}`,
    ),

  getTimesheet: (id: string) =>
    fetchApi<TimesheetDayRow>(`/employee/timesheets/${id}`),

  getPayrollSummary: (query: Record<string, unknown> = {}) =>
    fetchApi<{
      data: PayrollLineSummary[];
      latest: PayrollLineSummary | null;
      meta: { page: number; limit: number; total: number };
      disclaimer: string;
    }>(`/employee/payroll/summary${qs(query)}`),

  getPayrollLine: (id: string) =>
    fetchApi<PayrollLineSummary>(`/employee/payroll/lines/${id}`),

  getPendingHr: () =>
    fetchApi<{
      data: PendingHrItem[];
      meta: {
        total: number;
        claims: number;
        events: number;
        timesheets: number;
      };
    }>("/employee/pending-hr"),

  getHomeInsights: () => fetchApi<HomeInsights>("/employee/home-insights"),

  getContracts: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<EmployeeContractRow>>(
      `/employee/contracts${qs(query)}`,
    ),

  // ----- Leaves -----
  getLeaves: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<LeaveApplication>>(
      `/employee/leaves${qs(query)}`,
    ),

  createLeave: (data: {
    startDate: string;
    endDate: string;
    leaveTypeId?: string;
    reason?: string;
  }) =>
    fetchApi<LeaveApplication>("/employee/leaves", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  createLeaveWithDocument: async (data: {
    startDate: string;
    endDate: string;
    leaveTypeId?: string;
    reason?: string;
    file?: { uri: string; name: string; mimeType?: string };
  }) => {
    const form = new FormData();
    form.append("startDate", data.startDate);
    form.append("endDate", data.endDate);
    if (data.leaveTypeId) form.append("leaveTypeId", data.leaveTypeId);
    if (data.reason) form.append("reason", data.reason);
    if (data.file) {
      form.append("supportDocument", {
        uri: data.file.uri,
        name: data.file.name,
        type: data.file.mimeType ?? "application/octet-stream",
      } as unknown as Blob);
    }
    return fetchApi<LeaveApplication>("/employee/leaves", { method: "POST", body: form });
  },

  getLeaveBalances: (query: Record<string, unknown> = {}) =>
    fetchApi<LeaveBalancesResponse>(`/employee/leave-balances${qs(query)}`),

  getLeaveTypes: () => fetchApi<{ data: LeaveType[] }>("/employee/leave-types"),

  // ----- Shift swaps -----
  getShiftSwaps: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<ShiftSwapRequest>>(`/shift-swaps${qs(query)}`),

  /** Self-service swap creation (uses employee portal route, not the admin route). */
  createShiftSwap: (data: {
    shiftAssignmentId?: string;
    targetEmployeeId?: string;
    swapDate: string;
    reason?: string;
  }) =>
    fetchApi<ShiftSwapRequest>("/employee/shift-swaps", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  respondToShiftSwap: (id: string, accept: boolean) =>
    fetchApi<ShiftSwapRequest>(`/employee/shift-swaps/${encodeURIComponent(id)}/respond`, {
      method: "POST",
      body: JSON.stringify({ accept }),
    }),

  cancelShiftSwap: (id: string) =>
    fetchApi<ShiftSwapRequest>(`/employee/shift-swaps/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  // ----- Planning -----
  getPlanningCalendar: (query: Record<string, unknown> = {}) =>
    fetchApi<{ from: string; to: string; branchId: string | null; days: PlanningCalendarDay[] }>(
      `/planning/calendar${qs(query)}`,
    ),

  // ----- Employees / colleagues -----
  getColleagues: (query: Record<string, unknown> = {}) => {
    const { search, q, ...rest } = query;
    return fetchApi<PaginatedResponse<Colleague>>(
      `/employee/colleagues${qs({ ...rest, q: q ?? search })}`,
    );
  },

  // ----- Push devices (FCM / Expo) -----
  registerDevice: (data: { token: string; platform: "IOS" | "ANDROID" | "WEB" }) =>
    fetchApi<{ id: string; platform: string; isActive: boolean }>(
      "/devices/register",
      { method: "POST", body: JSON.stringify(data) },
    ),

  removeDevice: (data: { token: string }) =>
    fetchApi<{ ok: boolean }>("/devices/remove", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // ----- In-app notifications -----
  getNotifications: (query: Record<string, unknown> = {}) =>
    fetchApi<{
      data: Array<{
        id: string;
        type: string;
        title: string;
        body: string;
        readAt: string | null;
        createdAt: string;
        meta?: Record<string, unknown> | null;
      }>;
      meta: { unreadCount: number };
    }>(`/notifications${qs(query)}`),

  getUnreadNotificationCount: () =>
    fetchApi<{ count: number }>("/notifications/unread-count"),

  markNotificationRead: (id: string) =>
    fetchApi(`/notifications/${id}/read`, { method: "PATCH" }),

  markAllNotificationsRead: () =>
    fetchApi("/notifications/read-all", { method: "PATCH" }),

  // ----- QR punch (employee scans kiosk challenge) -----
  scanQrPunch: (payload: string) =>
    fetchApi<{
      ok: true;
      message: string;
      eventType: string;
      occurredAt?: string;
      eventStatus?: string;
      reviewReason?: { code: string; label: string } | null;
      location?: {
        id: string;
        name: string;
        type: string;
        clientLabel: string | null;
      } | null;
      kiosk?: { id: string; name: string; branchName: string | null };
      employee: { id: string; firstName: string; lastName: string };
      challengeId: string;
    }>("/employee/qr-punch/scan", {
      method: "POST",
      body: JSON.stringify({ payload }),
    }),

  syncQrPunches: (
    items: Array<{ clientId: string; payload: string; scannedAt: string }>,
  ) =>
    fetchApi<{
      results: Array<
        | {
            clientId: string;
            ok: true;
            message: string;
            eventType?: string;
            eventStatus?: string;
            reviewReason?: { code: string; label: string } | null;
            location?: {
              id: string;
              name: string;
              type: string;
              clientLabel: string | null;
            } | null;
            challengeId?: string;
            acknowledgedAt?: string;
          }
        | { clientId: string; ok: false; errorCode: string; message: string }
      >;
    }>("/employee/qr-punch/sync", {
      method: "POST",
      body: JSON.stringify({ items }),
    }),

  getBreakResumeStatus: () =>
    fetchApi<BreakResumeStatus>("/employee/break-resume/status"),

  getTodaySchedule: () =>
    fetchApi<{
      date: string;
      kind: "scheduled" | "off" | "leave" | "holiday";
      isWorkDay: boolean;
      leaveType: string | null;
      holidayName: string | null;
      shift: {
        name: string;
        startTime: string | null;
        endTime: string | null;
        /** Tolérance de retard de l'horaire, en minutes. */
        lateGraceMinutes?: number | null;
        source: "assignment" | "day_exception" | "employee_default" | "company_default" | null;
      } | null;
      scheduleSource: "assignment" | "day_exception" | "employee_default" | "company_default" | null;
    }>("/employee/today-schedule"),

  resumeBreak: (data: { latitude: number; longitude: number }) =>
    fetchApi<{ message: string }>("/employee/break-resume", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  trackAnalyticsEvent: (data: {
    event: string;
    platform?: "ios" | "android" | "web";
  }) =>
    fetchApi<{ ok: boolean; stored: boolean }>("/analytics/events", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // ----- Messages -----
  getConversations: (query: Record<string, unknown> = {}) =>
    fetchApi<PaginatedResponse<ConversationSummary>>(
      `/employee/messages${qs(query)}`,
    ),

  getConversation: (id: string) =>
    fetchApi<ConversationDetail>(`/employee/messages/${id}`),

  createConversation: (data: { subject: string; body: string }) =>
    fetchApi<ConversationDetail>("/employee/messages", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  replyToConversation: (id: string, body: string) =>
    fetchApi<ConversationMessage>(`/employee/messages/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
};
