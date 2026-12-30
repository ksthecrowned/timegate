import type { GlobalSearchResult } from './search'

export type SearchKind = keyof GlobalSearchResult['results'] | 'pages'

export type RecentSearchItem = { kind: SearchKind; label: string; href: string }

const MAX_RECENTS = 5

const storageKey = (userId: string) => `timegate.dashboard.search-recents.v1:${userId}`

function isRecent(value: unknown): value is RecentSearchItem {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return (
    typeof row.kind === 'string' &&
    typeof row.label === 'string' &&
    typeof row.href === 'string' &&
    row.href.startsWith('/') &&
    !row.href.startsWith('//')
  )
}

export function loadRecentSearches(userId: string): RecentSearchItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isRecent).slice(0, MAX_RECENTS) : []
  } catch {
    return []
  }
}

export function addRecentSearch(userId: string, { kind, label, href }: RecentSearchItem) {
  try {
    const others = loadRecentSearches(userId).filter((item) => item.href !== href)
    localStorage.setItem(
      storageKey(userId),
      JSON.stringify([{ kind, label, href }, ...others].slice(0, MAX_RECENTS)),
    )
  } catch {
    // Stockage indisponible : pas d'historique.
  }
}

export function clearRecentSearches(userId: string) {
  try {
    localStorage.removeItem(storageKey(userId))
  } catch {
    // ignore
  }
}
