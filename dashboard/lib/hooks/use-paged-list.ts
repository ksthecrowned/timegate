import { matchesSearch, pageOf } from '@/lib/list-paging'
import { useEffect, useMemo, useRef, useState } from 'react'

export type PagedList<T> = {
  query: string
  setQuery: (query: string) => void
  setPage: (page: number) => void
  /** Lignes de la page affichée. */
  rows: T[]
  /** Toutes les lignes qui correspondent à la recherche. */
  filtered: T[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** Recherche et pagination d'une liste déjà chargée. */
export function usePagedList<T>(
  items: T[],
  {
    text,
    pageSize = 25,
    resetKey = '',
  }: {
    /** Texte dans lequel chercher ; à omettre si la liste n'a pas de recherche. */
    text?: (item: T) => string
    pageSize?: number
    /** Revient à la première page quand il change (filtre, période…). */
    resetKey?: string
  } = {},
): PagedList<T> {
  const [query, setQueryState] = useState('')
  const [page, setPage] = useState(1)
  const textRef = useRef(text)
  textRef.current = text

  useEffect(() => setPage(1), [resetKey])

  const filtered = useMemo(() => {
    const textOf = textRef.current
    return textOf && query.trim() ? items.filter((item) => matchesSearch(textOf(item), query)) : items
  }, [items, query])

  return {
    query,
    setQuery: (next) => {
      setQueryState(next)
      setPage(1)
    },
    setPage,
    filtered,
    total: items.length,
    pageSize,
    ...pageOf(filtered, page, pageSize),
  }
}
