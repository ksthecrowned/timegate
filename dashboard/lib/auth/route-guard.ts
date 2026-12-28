import { sessionCookieNamesFor } from '@/lib/auth/cookies'
import type { TimeGateRole } from '@/lib/timegate/types'

const roleRules: Array<{ prefix: string; roles: TimeGateRole[] }> = [
  { prefix: '/payroll-runs', roles: ['ADMIN'] },
  { prefix: '/compensation-grid', roles: ['ADMIN'] },
  { prefix: '/pay-groups', roles: ['ADMIN'] },
  { prefix: '/system-config', roles: ['ADMIN'] },
  { prefix: '/subscriptions', roles: ['ADMIN'] },
  { prefix: '/holidays', roles: ['ADMIN'] },
  { prefix: '/departments', roles: ['ADMIN'] },
  { prefix: '/designations', roles: ['ADMIN'] },
  { prefix: '/employment-types', roles: ['ADMIN'] },
  { prefix: '/users', roles: ['ADMIN'] },
  { prefix: '/organization', roles: ['ADMIN'] },
  { prefix: '/contracts', roles: ['ADMIN'] },
  { prefix: '/leave-types', roles: ['ADMIN'] },
  { prefix: '/shift-types', roles: ['ADMIN'] },
  { prefix: '/audit-logs', roles: ['ADMIN'] },
  { prefix: '/face-recognition-logs', roles: ['ADMIN'] },
]

/** Un responsable consulte ces fiches ; seul un administrateur les crée, modifie ou supprime (règle de l’API). */
const ADMIN_WRITE = /^\/(employees|branches|kiosks|locations|leaves)(\/|$)/

export function isAdminOnlyWrite(pathname: string, role?: TimeGateRole | null): boolean {
  return role === 'MANAGER' && ADMIN_WRITE.test(pathname)
}

export const publicPaths = new Set([
  '/login',
  '/signup',
  '/forgot-password',
  '/activate',
  '/privacy',
])

/** Préfixes authentifiés — source unique pour middleware + garde de routes. */
export const protectedPathPrefixes = [
  '/manager',
  '/employees',
  '/contracts',
  '/branches',
  '/locations',
  '/kiosks',
  '/client-missions',
  '/messages',
  '/departments',
  '/designations',
  '/employment-types',
  '/shift-types',
  '/shift-assignments',
  '/planning',
  '/shift-swaps',
  '/work-days',
  '/leaves',
  '/leave-types',
  '/absences',
  '/late-records',
  '/attendance',
  '/anomalies',
  '/timesheets',
  '/face-recognition-logs',
  '/payroll-runs',
  '/compensation-grid',
  '/pay-groups',
  '/holidays',
  '/users',
  '/audit-logs',
  '/subscriptions',
  '/system-config',
  '/organization',
  '/punch-claims',
  '/profile',
  '/trusted-devices',
] as const

export const sessionCookieNames = sessionCookieNamesFor()

export function isProtectedAppPath(pathname: string): boolean {
  if (publicPaths.has(pathname)) return false
  if (pathname === '/c' || pathname.startsWith('/c/')) return false
  if (pathname === '/') return true
  return protectedPathPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

export function isRoleAllowedForPathname(
  pathname: string,
  role?: TimeGateRole | null,
): boolean {
  if (/\/(new|import|edit)$/.test(pathname) && isAdminOnlyWrite(pathname, role)) return false
  const rule = roleRules.find((entry) => pathname.startsWith(entry.prefix))
  if (!rule) return true
  if (!role) return false
  return rule.roles.includes(role)
}
