export type LeaveCountMode = 'WORKING_DAYS' | 'CALENDAR_DAYS'

export const COUNT_MODE_LABELS: Record<LeaveCountMode, string> = {
  WORKING_DAYS: 'Jours travaillés',
  CALENDAR_DAYS: 'Jours calendaires',
}

export const COUNT_MODE_HINTS: Record<LeaveCountMode, string> = {
  WORKING_DAYS: 'Les jours de repos de l’employé et les fériés ne sont pas retirés du solde.',
  CALENDAR_DAYS: 'Tous les jours de la période sont retirés, repos et fériés compris.',
}

/** Effet d'un changement de décompte, calculé par l'API. */
export type CountModePreview = {
  year: number
  leaves: number
  gaining: number
  daysReturned: number
  losing: number
  daysTaken: number
}

const plural = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 's' : ''}`

export function countModeEffect(preview: CountModePreview): string {
  const parts = [
    preview.gaining
      ? `${plural(preview.gaining, 'employé')} ${preview.gaining > 1 ? 'récupèrent' : 'récupère'} ${plural(preview.daysReturned, 'jour')} au total`
      : '',
    preview.losing
      ? `${plural(preview.losing, 'employé')} ${preview.losing > 1 ? 'perdent' : 'perd'} ${plural(preview.daysTaken, 'jour')} au total`
      : '',
  ].filter(Boolean)
  return parts.length
    ? `Sur les congés déjà acceptés depuis le 1er janvier ${preview.year} : ${parts.join(', et ')}.`
    : 'Aucun solde ne change : seuls les prochains congés suivront ce décompte.'
}

/** « 12 jours travaillés » ; sans réglage connu, « 12 jours ». */
export function countedDays(days: number, mode?: LeaveCountMode): string {
  const unit = mode === 'WORKING_DAYS' ? ' travaillé' : mode === 'CALENDAR_DAYS' ? ' calendaire' : ''
  const s = days > 1 ? 's' : ''
  return `${days.toLocaleString('fr-FR')} jour${s}${unit}${unit ? s : ''}`
}
