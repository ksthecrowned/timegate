import { foldText } from '@/lib/timegate/search-helpers'

/** Vrai si le texte contient tous les mots cherchés, sans tenir compte des accents ni des majuscules. */
export function matchesSearch(text: string, query: string): boolean {
  const folded = foldText(text)
  return foldText(query).split(/\s+/).filter(Boolean).every((word) => folded.includes(word))
}

/** Page demandée, ramenée à la dernière page existante si la liste a raccourci. */
export function pageOf<T>(items: T[], page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const current = Math.min(Math.max(1, page), totalPages)
  return { page: current, totalPages, rows: items.slice((current - 1) * pageSize, current * pageSize) }
}
