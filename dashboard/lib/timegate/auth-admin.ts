import { http } from '@/lib/http'
import type { TimeGateRole } from '@/lib/timegate/types'

export type AdminUserEmployee = {
  id: string
  name: string
  status: string
  site?: string | null
}

export type ManagedLocationSummary = {
  id: string
  name: string
  type: string
  clientLabel?: string | null
}

export type AdminUser = {
  id: string
  email: string
  firstName?: string | null
  lastName?: string | null
  role: TimeGateRole
  timeGateRole?: TimeGateRole
  enabled?: boolean
  createdAt: string
  employee?: AdminUserEmployee | null
  managedLocations?: ManagedLocationSummary[]
}

export function adminUserName(user: AdminUser): string {
  return user.employee?.name ?? [user.firstName, user.lastName].filter(Boolean).join(' ')
}

/** Un compte employé s'ouvre sur la fiche de l'employé. */
export function adminUserHref(user: AdminUser): string {
  return user.role === 'EMPLOYEE' && user.employee ? `/employees/${user.employee.id}` : `/users/${user.id}`
}

/** Sites de la personne. `scopedManagers` : l'offre limite les responsables à leurs sites. */
export function adminUserSites(user: AdminUser, scopedManagers: boolean): string {
  if (user.role === 'EMPLOYEE') return user.employee?.site ?? ''
  if (user.role === 'ADMIN' || !scopedManagers) return 'Tous les sites'
  return user.managedLocations?.map((location) => location.name).join(', ') || 'Aucun site'
}

export function listAdminUsers() {
  return http.get<AdminUser[]>('/auth/users')
}

export function setUserAccess(userId: string, enabled: boolean) {
  return http.patch<{ id: string; enabled: boolean }>(`/auth/users/${userId}/access`, { enabled })
}

export function getManagedLocations(userId: string) {
  return http.get<{
    userId: string
    role: TimeGateRole | null
    locations: ManagedLocationSummary[]
  }>(`/auth/users/${userId}/managed-locations`)
}

export function setManagedLocations(userId: string, locationIds: string[]) {
  return http.patch<{ userId: string; locations: ManagedLocationSummary[] }>(
    `/auth/users/${userId}/managed-locations`,
    { locationIds },
  )
}
