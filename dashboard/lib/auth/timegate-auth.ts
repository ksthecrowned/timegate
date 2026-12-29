import { TIMEGATE_AUTH_ROUTES } from '@/lib/auth/constants'
import { http } from '@/lib/http'
import { HttpError } from '@/lib/http/errors'
import type {
  LoginResponse,
  SignupResponse,
  SubscriptionStatus,
  TimeGateUser,
} from '@/lib/timegate/types'

export type SignupPayload = {
  organizationName: string
  organizationSize: '1-10' | '11-50' | '51-200' | '201-500' | '500+'
  contactRole: 'founder' | 'executive' | 'hr' | 'manager' | 'operations' | 'other'
  sku?: string
  adminEmail: string
  adminPassword: string
  adminFirstName: string
  adminLastName: string
  industrySector?: string
  expectedSiteCount?: string
  workforceModel?: string
  schedulePattern?: string
  countryCode?: string
  referralSource?: string
}

export type LoginPayload = {
  email: string
  password: string
  companyId?: string
}

export type CompanyChoice = { id: string; name: string }

/** POST /auth/signup */
export function signupTimeGate(payload: SignupPayload): Promise<SignupResponse> {
  return http.post<SignupResponse>(TIMEGATE_AUTH_ROUTES.signup, payload, { skipAuth: true })
}

/** POST /auth/company/login */
export function loginTimeGate(payload: LoginPayload): Promise<LoginResponse> {
  return http.post<LoginResponse>(TIMEGATE_AUTH_ROUTES.login, payload, { skipAuth: true })
}

/** POST /auth/employee/login */
export function loginEmployeeTimeGate(payload: {
  email: string
  password: string
}): Promise<{ access_token: string }> {
  return http.post(TIMEGATE_AUTH_ROUTES.employeeLogin, payload, { skipAuth: true })
}

/** GET /auth/me */
export function fetchTimeGateMe(accessToken: string): Promise<TimeGateUser> {
  return http.get<TimeGateUser>(TIMEGATE_AUTH_ROUTES.me, { accessToken })
}

/** GET /auth/subscription-status */
export function fetchSubscriptionStatus(accessToken: string): Promise<SubscriptionStatus> {
  return http.get<SubscriptionStatus>(TIMEGATE_AUTH_ROUTES.subscriptionStatus, { accessToken })
}

/** POST /auth/activate */
export function activateSubscription(
  accessToken: string,
  activationKey: string,
): Promise<SubscriptionStatus> {
  return http.post<SubscriptionStatus>(
    TIMEGATE_AUTH_ROUTES.activate,
    { activationKey },
    { accessToken },
  )
}

/** Entreprises proposées quand le même e-mail et le même mot de passe en ouvrent plusieurs (409). */
export function companyChoices(error: unknown): CompanyChoice[] {
  if (!(error instanceof HttpError) || error.status !== 409) return []
  const body = error.body as { companies?: CompanyChoice[] } | null
  return Array.isArray(body?.companies) ? body.companies : []
}

/** POST /auth/forgot-password — même réponse qu'il existe un compte ou non. */
export function requestPasswordReset(email: string): Promise<{ ok: true }> {
  return http.post(TIMEGATE_AUTH_ROUTES.forgotPassword, { email }, { skipAuth: true })
}

/** POST /auth/verify-reset-code */
export function verifyResetCode(
  email: string,
  code: string,
): Promise<{ ok: true; resetToken: string; expiresIn: number }> {
  return http.post(TIMEGATE_AUTH_ROUTES.verifyResetCode, { email, code }, { skipAuth: true })
}

/** POST /auth/reset-password */
export function resetPassword(resetToken: string, newPassword: string): Promise<{ ok: true }> {
  return http.post(TIMEGATE_AUTH_ROUTES.resetPassword, { resetToken, newPassword }, { skipAuth: true })
}

/** POST /auth/logout — revoke refresh token (best-effort). */
export async function logoutAdmin(refreshToken?: string | null): Promise<void> {
  if (!refreshToken) return
  try {
    await http.post(TIMEGATE_AUTH_ROUTES.logout, { refresh_token: refreshToken }, { skipAuth: true })
  } catch {
    // Ignore revoke failures on sign-out.
  }
}
