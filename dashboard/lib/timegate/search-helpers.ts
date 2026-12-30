import type { NavSection } from '@/lib/navigation'

/** Sans accents ni majuscules, caractère par caractère : les positions du texte d'origine sont gardées. */
function foldChars(text: string): string[] {
  return Array.from(text).map((char) =>
    char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(),
  )
}

export function foldText(text: string): string {
  return foldChars(text).join('')
}

export type TextPart = { text: string; match: boolean }

/** Découpe un libellé pour mettre en gras la première occurrence de la recherche. */
export function highlightParts(label: string, query: string): TextPart[] {
  const needle = foldText(query.trim())
  if (!needle) return [{ text: label, match: false }]
  const chars = Array.from(label)
  const folded = foldChars(label)
  for (let start = 0; start < chars.length; start++) {
    let acc = ''
    let end = start
    while (end < chars.length && acc.length < needle.length) acc += folded[end++]
    if (acc !== needle) continue
    return [
      { text: chars.slice(0, start).join(''), match: false },
      { text: chars.slice(start, end).join(''), match: true },
      { text: chars.slice(end).join(''), match: false },
    ].filter((part) => part.text)
  }
  return [{ text: label, match: false }]
}

export type PageMatch = { label: string; href: string; meta: string | null; faIcon: string }

/** Écrans du menu dont le nom contient tous les mots cherchés ; sans recherche, l'ordre du menu. */
export function findPages(sections: NavSection[], query: string, limit = 5): PageMatch[] {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  const pages = sections
    .flatMap((section) => section.items)
    .flatMap((item) =>
      item.tabs.map((tab) => ({
        label: tab.label,
        href: tab.href,
        meta: tab.label === item.label ? null : item.label,
        faIcon: item.faIcon,
      })),
    )
    .filter((page) => {
      const text = foldText(`${page.label} ${page.meta ?? ''}`)
      return words.every((word) => text.includes(word))
    })
  const rank = (page: PageMatch) => (words[0] && foldText(page.label).startsWith(words[0]) ? 0 : 1)
  return pages.sort((a, b) => rank(a) - rank(b)).slice(0, limit)
}
