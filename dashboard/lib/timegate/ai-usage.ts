export type AiUsageHistory = {
  daily: Array<{ date: string; tokens: number }>
  sessions: number
  /** Questions par jour et par personne. */
  questions?: Array<{ date: string; userId: string | null; questions: number }>
  users?: Array<{ id: string; name: string }>
}

/** Les `days` derniers jours, jours sans question compris. `today` : `YYYY-MM-DD` (UTC, comme l'API). */
export function aiUsagePeriod(history: AiUsageHistory | null, days: number, today: string) {
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(Date.parse(today) - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  )
  const rows = (history?.questions ?? []).filter((row) => row.date >= dates[0])
  const sum = (list: typeof rows) => list.reduce((total, row) => total + row.questions, 0)
  const names = new Map(history?.users?.map((user) => [user.id, user.name]))
  const people = [...new Set(rows.map((row) => row.userId))]
    .map((id) => ({
      id: id ?? '',
      name: (id && names.get(id)) || 'Compte supprimé',
      questions: sum(rows.filter((row) => row.userId === id)),
    }))
    .sort((a, b) => b.questions - a.questions)
  return {
    total: sum(rows),
    people,
    daily: dates.map((date) => ({ date, questions: sum(rows.filter((row) => row.date === date)) })),
  }
}
