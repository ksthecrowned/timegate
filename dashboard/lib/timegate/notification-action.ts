import { isHiddenModulePath } from '@/lib/modules'
import type { NotificationItem } from './notifications'

/** Alertes qui attendent une décision ou une correction. Les autres informent seulement. */
const NEEDS_ACTION = new Set([
  'PUNCH_REVIEW_REQUIRED',
  'UNCLOSED_CHECK_IN',
  'ANOMALY_BEFORE_PAYROLL',
  'LEAVE_REQUEST_PENDING',
  'DEVICE_APPROVAL_PENDING',
  'SHIFT_SWAP_PENDING',
  'HR_CONTRACT_EXPIRING',
  'HR_DOCUMENT_MISSING',
  'PAYROLL_DUE_SOON',
  'PAYROLL_OVERDUE',
  'SUBSCRIPTION_TRIAL_REMINDER',
  'SUBSCRIPTION_EXPIRING',
  'SUBSCRIPTION_GRACE',
  'SUBSCRIPTION_BLOCKED',
  'SUBSCRIPTION_QUOTA_REACHED',
])

export function notificationNeedsAction(type: string): boolean {
  return NEEDS_ACTION.has(type)
}

export type NotificationAction = { href: string; label: string; needsAction: boolean }

/** Suite proposée pour une alerte : « Traiter », un lien pour consulter, ou rien. */
export function notificationAction(
  item: Pick<NotificationItem, 'type' | 'meta' | 'createdAt'>,
  now = new Date(),
): NotificationAction | null {
  const meta =
    item.meta && typeof item.meta === 'object' && !Array.isArray(item.meta)
      ? (item.meta as Record<string, unknown>)
      : {}
  const text = (key: string) => {
    const value = meta[key]
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }
  const id = (key: string) => {
    const value = text(key)
    return value ? encodeURIComponent(value) : null
  }
  const raw = text('href')
  const href =
    raw && raw.startsWith('/') && !raw.startsWith('//') && !isHiddenModulePath(raw.split(/[?#]/)[0])
      ? raw
      : null

  if (notificationNeedsAction(item.type)) {
    const target = href ?? actionTarget(item.type, id, 'branchId' in meta)
    return target ? { href: target, label: 'Traiter', needsAction: true } : null
  }

  const view = (target: string, label: string) => ({ href: target, label, needsAction: false })
  // L'accueil ne montre que la journée en cours : inutile pour une alerte plus ancienne.
  if (href?.startsWith('/?')) {
    if (new Date(item.createdAt).toDateString() === now.toDateString()) {
      return view(href, 'Voir la présence du jour')
    }
  } else if (href) {
    return view(href, item.type === 'ASSIGNMENT_EXPIRING' ? 'Voir l’affectation' : 'Voir le détail')
  }
  if (id('kioskId')) return view(`/kiosks/${id('kioskId')}`, 'Voir la borne')
  if (id('leaveId')) return view(`/leaves/${id('leaveId')}`, 'Voir le congé')
  if (id('employeeId')) return view(`/employees/${id('employeeId')}`, 'Voir l’employé')
  if (item.type.startsWith('SUBSCRIPTION_')) return view('/activate', 'Voir l’abonnement')
  return null
}

/** Alertes à traiter envoyées sans lien. */
function actionTarget(
  type: string,
  id: (key: string) => string | null,
  forManager: boolean,
): string | null {
  if (type === 'UNCLOSED_CHECK_IN') return '/manager/inbox'
  // Envoyée aussi à l'employé concerné, qui n'a rien à valider : sans site dans ce cas.
  if (type === 'PUNCH_REVIEW_REQUIRED') return forManager ? '/manager/inbox' : null
  if (type === 'LEAVE_REQUEST_PENDING') return id('leaveId') ? `/leaves/${id('leaveId')}` : '/leaves'
  if (type === 'SHIFT_SWAP_PENDING') return '/shift-swaps'
  if (type === 'DEVICE_APPROVAL_PENDING') {
    return id('employeeId') ? `/employees/${id('employeeId')}?tab=access` : '/trusted-devices'
  }
  if (type.startsWith('HR_')) return id('employeeId') ? `/employees/${id('employeeId')}?tab=contracts` : null
  if (type.startsWith('SUBSCRIPTION_')) return '/activate'
  return null
}
