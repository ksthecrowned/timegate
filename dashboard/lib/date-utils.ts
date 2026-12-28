/** Mois long fr-FR avec majuscule initiale (ex. « Mars »). */
function formatMonthLongCapitalized(date: Date): string {
  const month = date.toLocaleDateString('fr-FR', { month: 'long' })
  return month.charAt(0).toUpperCase() + month.slice(1)
}

/** Formate une date pour l'affichage (ex. « 26 Mars 2026 »). */
export function formatDisplayDate(date: Date | null | undefined): string {
  if (!date) return ''
  return `${date.getDate()} ${formatMonthLongCapitalized(date)} ${date.getFullYear()}`
}

/** Convertit une Date en chaîne ISO `YYYY-MM-DD` (format API). */
export function toIsoDate(date: Date | null | undefined): string {
  if (!date) return ''
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Parse une chaîne ISO `YYYY-MM-DD` en Date locale (sans décalage UTC). */
export function fromIsoDate(iso: string): Date | null {
  if (!iso) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const [, y, m, d] = match
  return new Date(Number(y), Number(m) - 1, Number(d))
}

/** Vrai seulement pour un jour civil réel, au format exact `YYYY-MM-DD`. */
export function isIsoDate(value: string | null | undefined): value is string {
  const parsed = value ? fromIsoDate(value) : null
  return parsed !== null && toIsoDate(parsed) === value
}

/** Extrait `YYYY-MM-DD` depuis une date API (ISO complète ou date seule). */
export function normalizeApiDate(value: string | null | undefined): string {
  if (!value) return ''
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim())
  return match?.[1] ?? ''
}

/** Parse une date API en Date locale (jour civil, sans décalage UTC). */
export function parseApiDate(value: string | null | undefined): Date | null {
  const normalized = normalizeApiDate(value)
  if (normalized) return fromIsoDate(normalized)
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
}

/** Affiche une date API au format « 26 Mars 2026 ». */
export function formatApiDate(value: string | null | undefined): string {
  const date = parseApiDate(value)
  if (!date) return '—'
  return formatDisplayDate(date)
}

/** Alias de `formatApiDate` (même plafond d’affichage). */
export function formatApiDateLong(value: string | null | undefined): string {
  return formatApiDate(value)
}

/** Affiche une date API au format court (ex. « mer. 1 janv. »). */
export function formatApiDateShort(value: string | null | undefined): string {
  const date = parseApiDate(value)
  if (!date) return '—'
  return date.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

/** Affiche une date/heure API au format « 26 Mars 2026, 14:30 ». */
export function formatApiDateTime(value: string | null | undefined, timeZone?: string | null): string {
  if (!value) return '—'
  let parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  // Un passage se lit à l'heure du site, pas à celle du navigateur.
  if (timeZone) parsed = new Date(parsed.toLocaleString('en-US', { timeZone }))
  const time = parsed.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${formatDisplayDate(parsed)}, ${time}`
}
