import { formatApiDateShort } from '@/lib/date-utils'
import { employeeDisplayName } from '@/lib/timegate/employee-display'
import { leaveProgress } from '@/lib/timegate/leave-progress'
import type { ManagerInboxItem } from '@/lib/timegate/manager'
import { formatMinutes, formatTimesheetAnomalyLabel, parseTimesheetAnomalyFlags } from '@/lib/timegate/timesheets'

const SOON_DAYS = 7

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const minutes = (value: unknown) => (typeof value === 'number' ? value : null)

/** Heures validables telles quelles. `null` s'il faut d'abord corriger (départ oublié) ou si rien n'est à valider. */
export function validatableMinutes(item: ManagerInboxItem): number | null {
  if (item.type !== 'TIMESHEET_DAY' || item.meta?.unclosed) return null
  return minutes(item.meta?.workedMinutes)
}

/** Ce qu'il faut savoir pour décider sans ouvrir la fiche. */
export function inboxItemDetail(item: ManagerInboxItem): string {
  const meta = item.meta ?? {}
  if (item.type === 'LEAVE') {
    const [from, to] = [text(meta.fromDate), text(meta.toDate)]
    const days = leaveProgress(from, to, from)?.totalDays
    return [
      days ? (days === 1 ? formatApiDateShort(from) : `${formatApiDateShort(from)} → ${formatApiDateShort(to)}`) : 'Dates non précisées',
      days ? `${days} jour${days > 1 ? 's' : ''}` : '',
      text(meta.reason),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (item.type === 'TIMESHEET_DAY') {
    const worked = minutes(meta.workedMinutes)
    const late = minutes(meta.lateMinutes)
    return [
      formatApiDateShort(text(meta.workDate)),
      worked == null ? '' : `${formatMinutes(worked)} de travail`,
      late ? `${formatMinutes(late)} de retard` : '',
      ...parseTimesheetAnomalyFlags(meta.anomalyFlags as string[] | undefined).map(formatTimesheetAnomalyLabel),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  // Le nom est déjà sur la ligne du dessus.
  const name = item.employee ? employeeDisplayName(item.employee) : ''
  return [
    ...(item.subtitle ?? '').split(' — ').filter((part) => part && part !== name),
    ...(item.type === 'PUNCH_CLAIM' ? [formatApiDateShort(text(meta.workDate)), text(meta.reason)] : []),
  ]
    .filter((part) => part && part !== '—')
    .join(' · ')
}

/** Intitulé : le type de congé dit plus que « Demande de congé ». */
export function inboxItemTitle(item: ManagerInboxItem): string {
  return item.type === 'LEAVE' ? item.subtitle.split(' — ').at(-1) || item.title : item.title
}

/** Pour un congé, le temps qu'il reste pour répondre. */
export function leaveUrgency(item: ManagerInboxItem, today: string): { label: string; urgent: boolean } | null {
  if (item.type !== 'LEAVE') return null
  const from = text(item.meta?.fromDate)
  const progress = leaveProgress(from, text(item.meta?.toDate), today)
  if (!progress) return null
  if (progress.phase === 'past') return { label: 'Déposée après coup', urgent: false }
  if (progress.phase === 'current') return { label: 'Déjà commencé', urgent: true }
  const wait = (Date.parse(from) - Date.parse(today)) / 86_400_000
  return { label: progress.label, urgent: wait <= SOON_DAYS }
}

/** Demandes de la même personne qui se chevauchent : en accepter deux compterait les jours deux fois. */
export function overlappingLeaveIds(items: ManagerInboxItem[]): Set<string> {
  const leaves = items.filter((item) => item.type === 'LEAVE' && item.employee && item.meta?.fromDate && item.meta?.toDate)
  return new Set(
    leaves
      .filter((a) =>
        leaves.some(
          (b) =>
            a.id !== b.id &&
            a.employee!.id === b.employee!.id &&
            text(a.meta!.fromDate) <= text(b.meta!.toDate) &&
            text(b.meta!.fromDate) <= text(a.meta!.toDate),
        ),
      )
      .map((item) => item.id),
  )
}
