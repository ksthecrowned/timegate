import { http } from '@/lib/http'

export type TrustedDevice = {
  id: string
  deviceInstallId: string
  platform: string
  deviceLabel: string | null
  status: 'TRUSTED' | 'PENDING' | 'REVOKED'
  trustedAt: string | null
  lastSeenAt: string
  createdAt: string
  sharedDevice: boolean
  employee?: { id: string; name: string; email: string | null } | null
}

/** Demande en attente, avec de quoi décider. Champs absents si l'API est plus ancienne. */
export type PendingDevice = TrustedDevice & {
  site?: string | null
  jobTitle?: string | null
  currentDevices?: Pick<TrustedDevice, 'id' | 'platform' | 'deviceLabel' | 'lastSeenAt'>[]
  sharedWith?: { id: string; name: string }[]
}

export function listPendingTrustedDevices() {
  return http.get<{ data: PendingDevice[] }>('/trusted-devices/pending')
}

export function listEmployeeTrustedDevices(employeeId: string) {
  return http.get<{ data: TrustedDevice[] }>(`/employees/${employeeId}/trusted-devices`)
}

export function updateTrustedDeviceStatus(
  employeeId: string,
  deviceId: string,
  status: 'TRUSTED' | 'REVOKED',
) {
  return http.patch<TrustedDevice>(`/employees/${employeeId}/trusted-devices/${deviceId}`, {
    status,
  })
}

export function ensureEmployeePortalUser(employeeId: string) {
  return http.post<{ userId: string; email: string; hasPassword: boolean; created: boolean }>(
    `/employees/${employeeId}/portal-user`,
  )
}

/** Modèle et système. L'app envoie « Samsung SM-A155F · Android 14 » ; avant, seul le système est connu. */
export function deviceFacts(d: Pick<TrustedDevice, 'platform' | 'deviceLabel'>): {
  model: string | null
  system: string
} {
  const [model, system] = (d.deviceLabel ?? '').split(' · ').map((part) => part.trim())
  return { model: model || null, system: system || platformLabel(d.platform) }
}

export function platformLabel(platform: string): string {
  const p = platform.toLowerCase()
  if (p.includes('ios') || p.includes('iphone') || p.includes('ipad')) return 'iOS'
  if (p.includes('android')) return 'Android'
  if (p.includes('web')) return 'Web'
  return platform
}
