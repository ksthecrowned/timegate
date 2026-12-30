import { formatApiDate } from '@/lib/date-utils'
import type { SubscriptionStatus } from '@/lib/timegate/types'

const PLAN_LABELS: Record<string, string> = {
  TRIAL: 'Essai gratuit',
  STARTER: 'Essentiel',
  PRO: 'Pro',
  ENTERPRISE: 'Entreprise',
}

const UPGRADE_TARGET: Record<string, string> = {
  TRIAL: 'Pro',
  STARTER: 'Pro',
  PRO: 'Entreprise',
}

export function planLabel(plan?: string | null): string {
  if (!plan) return 'Abonnement'
  return PLAN_LABELS[plan.toUpperCase()] ?? plan
}

export function upgradeTargetPlan(plan?: string | null): string | null {
  if (!plan) return 'Pro'
  const target = UPGRADE_TARGET[plan.toUpperCase()]
  return target ?? null
}

export function subscriptionStatusLabel(status: SubscriptionStatus['status']): string {
  switch (status) {
    case 'TRIAL':
      return 'Essai gratuit'
    case 'ACTIVE':
      return 'Actif'
    case 'GRACE_READ_ONLY':
      return 'Grâce (lecture seule)'
    case 'BLOCKED':
      return 'Expiré'
    case 'SUSPENDED':
      return 'Suspendu'
    default:
      return 'Abonnement'
  }
}

/** Libellés courts pour la sidebar. */
export function subscriptionStatusShortLabel(status: SubscriptionStatus['status']): string {
  switch (status) {
    case 'TRIAL':
      return 'Essai'
    case 'ACTIVE':
      return 'Actif'
    case 'GRACE_READ_ONLY':
      return 'Grâce'
    case 'BLOCKED':
      return 'Expiré'
    case 'SUSPENDED':
      return 'Suspendu'
    default:
      return 'Abo'
  }
}

const CAPABILITIES: Record<string, string> = {
  multi_locations: 'Plusieurs sites',
  multi_kiosks: 'Plusieurs bornes sur un même site',
  client_missions: 'Missions chez vos clients',
  scoped_managers: 'Responsables limités à certains sites',
  anomaly_workflow: 'Suivi des anomalies',
}

/** Fonctions de l'offre, avec celles qu'elle n'inclut pas. */
export function planFeatures(capabilities: string[]) {
  return Object.entries(CAPABILITIES).map(([key, label]) => ({ label, included: capabilities.includes(key) }))
}

const remaining = (days: number | null | undefined) =>
  days == null || days < 0
    ? ''
    : days === 0
      ? ', c’est le dernier jour'
      : `, encore ${days.toLocaleString('fr-FR')} jour${days > 1 ? 's' : ''}`

/** L'échéance en une phrase. */
export function subscriptionDeadline(live: SubscriptionStatus): string {
  const sub = live.subscription
  if (!sub) return ''
  const end = formatApiDate(sub.expiresAt ?? sub.trialEndsAt)
  switch (live.status) {
    case 'TRIAL':
      return `Essai jusqu’au ${formatApiDate(sub.trialEndsAt ?? sub.expiresAt)}${remaining(sub.daysUntilExpiry)}`
    case 'GRACE_READ_ONLY':
      return sub.graceEndsAt
        ? `Terminé le ${end}. Lecture seule jusqu’au ${formatApiDate(sub.graceEndsAt)}${remaining(sub.daysUntilGraceEnd)}`
        : `Terminé le ${end}. Lecture seule`
    case 'BLOCKED':
      return `Terminé le ${end}`
    case 'SUSPENDED':
      return 'Suspendu. Contactez TimeGate'
    default:
      return sub.expiresAt ? `Valable jusqu’au ${end}${remaining(sub.daysUntilExpiry)}` : 'Sans date de fin'
  }
}

/** Places restantes ; `alert` à partir de 80 % utilisés. */
export function usageLeft(used: number, max: number) {
  const left = Math.max(0, max - used)
  return {
    text: left === 0 ? 'Maximum atteint' : `Encore ${left.toLocaleString('fr-FR')} possible${left > 1 ? 's' : ''}`,
    alert: used >= max * 0.8,
  }
}
