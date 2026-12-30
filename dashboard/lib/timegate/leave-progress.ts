import { normalizeApiDate } from '@/lib/date-utils'

const utcDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`

export type LeaveProgress = {
  phase: 'current' | 'upcoming' | 'past'
  /** Durée en jours calendaires, premier et dernier jour compris. */
  totalDays: number
  /** Jours entamés, aujourd'hui compris. */
  elapsedDays: number
  label: string
}

/** Où en est un congé à la date `today` (`YYYY-MM-DD`). `null` si une date manque. */
export function leaveProgress(
  fromDate: string | null,
  toDate: string | null,
  today: string,
): LeaveProgress | null {
  const from = normalizeApiDate(fromDate)
  const to = normalizeApiDate(toDate)
  if (!from || !to) return null
  const totalDays = utcDay(to) - utcDay(from) + 1

  if (today < from) {
    const wait = utcDay(from) - utcDay(today)
    return {
      phase: 'upcoming',
      totalDays,
      elapsedDays: 0,
      label: wait === 1 ? 'Commence demain' : `Commence dans ${plural(wait, 'jour')}`,
    }
  }
  if (today > to) {
    return { phase: 'past', totalDays, elapsedDays: totalDays, label: 'Terminé' }
  }
  const left = utcDay(to) - utcDay(today)
  return {
    phase: 'current',
    totalDays,
    elapsedDays: totalDays - left,
    label:
      left === 0
        ? 'Dernier jour aujourd’hui'
        : left === 1
          ? 'Se termine demain'
          : `Encore ${plural(left, 'jour')}`,
  }
}
