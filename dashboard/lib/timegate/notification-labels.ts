import { isModuleEnabled } from '@/lib/modules'

/** Libellés FR pour les types de notification TimeGate. */
const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  PUNCH_CHECK_IN: 'Pointage — entrée',
  PUNCH_CHECK_OUT: 'Pointage — sortie',
  PUNCH_BREAK: 'Pointage — pause',
  PUNCH_REVIEW_REQUIRED: 'Pointage à valider',
  PUNCH_OUTSIDE_WINDOW: 'Pointage hors fenêtre',
  PUNCH_LATE: 'Retard au pointage',
  ABSENCE_AUTO: 'Absence détectée',
  SHIFT_START_MISSING: 'Non arrivé au démarrage',
  UNCLOSED_CHECK_IN: 'Entrée non clôturée',
  UNCLOSED_CHECK_IN_REMINDER: 'Rappel — sortie oubliée',
  BREAK_RESUME_REMINDER: 'Rappel — reprise après pause',
  BREAK_OVERRUN: 'Pause dépassée',
  KIOSK_OFFLINE: 'Borne hors ligne',
  VERIFY_FAILURE_SPIKE: 'Pic d’échecs de vérification',
  SUBSCRIPTION_TRIAL_REMINDER: 'Abonnement — rappel essai',
  SUBSCRIPTION_EXPIRING: 'Abonnement — expiration proche',
  SUBSCRIPTION_GRACE: 'Abonnement — période de grâce',
  SUBSCRIPTION_BLOCKED: 'Abonnement — bloqué',
  SUBSCRIPTION_QUOTA_WARNING: 'Abonnement — quota bientôt atteint',
  SUBSCRIPTION_QUOTA_REACHED: 'Abonnement — quota atteint',
  LEAVE_REQUEST_PENDING: 'Congé — demande en attente',
  DEVICE_APPROVAL_PENDING: 'Téléphone à approuver',
  DEVICE_DECISION: 'Téléphone approuvé ou refusé (employé)',
  SHIFT_SWAP_REQUESTED: 'Échange de poste — proposé au collègue',
  SHIFT_SWAP_PENDING: 'Échange de poste — à valider',
  SHIFT_SWAP_DECISION: 'Échange de poste — réponse aux employés',
  LEAVE_APPROVED: 'Congé — approuvé',
  LEAVE_REJECTED: 'Congé — refusé',
  LEAVE_BALANCE_LOW: 'Congé — solde bas',
  HR_CONTRACT_EXPIRING: 'RH — contrat bientôt expiré',
  HR_DOCUMENT_MISSING: 'RH — document manquant',
  OVERTIME_THRESHOLD: 'Heures supplémentaires — seuil',
  MESSAGE_RECEIVED: 'Message reçu',
  PAYROLL_DUE_SOON: 'Paie — échéance proche',
  PAYROLL_OVERDUE: 'Paie — paiement en retard',
  ASSIGNMENT_EXPIRING: 'Affectation bientôt terminée',
  MISSION_NO_PUNCH: 'Mission sans pointage',
  ANOMALY_BEFORE_PAYROLL: 'Anomalies avant clôture du mois',
}

export type NotificationRuleGroupId =
  | 'punch'
  | 'leave'
  | 'subscription'
  | 'hr'
  | 'payroll'
  | 'other'

export type NotificationRuleGroup = {
  id: NotificationRuleGroupId
  label: string
}

const NOTIFICATION_GROUPS: NotificationRuleGroup[] = [
  { id: 'punch', label: 'Pointage' },
  { id: 'leave', label: 'Congés' },
  { id: 'payroll', label: 'Préparation de la paie' },
  { id: 'hr', label: 'RH' },
  { id: 'subscription', label: 'Abonnement' },
  { id: 'other', label: 'Autres' },
]

export function notificationTypeLabel(type: string): string {
  return NOTIFICATION_TYPE_LABELS[type] ?? type.replaceAll('_', ' ').toLowerCase()
}

/** Les alertes d'un module masqué n'ont pas à être réglées par le client. */
export function isNotificationTypeVisible(type: string): boolean {
  if (type.startsWith('PAYROLL_')) return isModuleEnabled('payroll')
  if (type === 'MESSAGE_RECEIVED') return isModuleEnabled('messages')
  if (type.startsWith('SHIFT_SWAP_')) return isModuleEnabled('shift_swaps')
  if (type === 'MISSION_NO_PUNCH') return isModuleEnabled('client_missions')
  return true
}

export function notificationTypeGroup(type: string): NotificationRuleGroupId {
  if (
    type.startsWith('PUNCH_') ||
    type.startsWith('UNCLOSED_') ||
    type.startsWith('BREAK_') ||
    type === 'ABSENCE_AUTO' ||
    type === 'SHIFT_START_MISSING' ||
    type === 'ASSIGNMENT_EXPIRING' ||
    type === 'MISSION_NO_PUNCH' ||
    type === 'ANOMALY_BEFORE_PAYROLL' ||
    type === 'KIOSK_OFFLINE' ||
    type.startsWith('DEVICE_') ||
    type.startsWith('SHIFT_SWAP_') ||
    type === 'VERIFY_FAILURE_SPIKE' ||
    type === 'OVERTIME_THRESHOLD'
  ) {
    return 'punch'
  }
  if (type.startsWith('LEAVE_')) return 'leave'
  if (type.startsWith('SUBSCRIPTION_')) return 'subscription'
  if (type.startsWith('HR_')) return 'hr'
  if (type.startsWith('PAYROLL_')) return 'payroll'
  return 'other'
}

export function notificationRuleGroups(): NotificationRuleGroup[] {
  return NOTIFICATION_GROUPS
}
