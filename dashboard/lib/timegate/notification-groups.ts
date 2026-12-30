import type { NotificationItem } from './notifications'

export type NotificationDayGroup = { label: string; items: NotificationItem[] }

function dayLabel(iso: string, now: Date): string {
  const date = new Date(iso)
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  // Arrondi : un changement d'heure ne décale pas le compte des jours.
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000)
  if (days <= 0) return "Aujourd'hui"
  if (days === 1) return 'Hier'
  if (days < 7) return '7 derniers jours'
  return 'Plus ancien'
}

/** Regroupe par jour des notifications déjà triées de la plus récente à la plus ancienne. */
export function groupNotificationsByDay(
  items: NotificationItem[],
  now = new Date(),
): NotificationDayGroup[] {
  const groups: NotificationDayGroup[] = []
  for (const item of items) {
    const label = dayLabel(item.createdAt, now)
    const last = groups[groups.length - 1]
    if (last?.label === label) last.items.push(item)
    else groups.push({ label, items: [item] })
  }
  return groups
}

/** Page à demander pour la suite. Un recouvrement est possible (doublons à retirer), jamais un trou. */
export function nextNotificationsPage(loaded: number, limit: number): number {
  return Math.floor(loaded / limit) + 1
}

export function mergeNotifications(
  current: NotificationItem[],
  next: NotificationItem[],
): NotificationItem[] {
  const known = new Set(current.map((item) => item.id))
  return [...current, ...next.filter((item) => !known.has(item.id))]
}
